import { readFile, rename, writeFile } from "node:fs/promises";
import { basename, isAbsolute } from "node:path";
import { randomUUID } from "node:crypto";
import type { CommandRule, DirectoryGrant, Grants, RuleList } from "./filesystem-status";

function invalid(): never { throw new Error("本机授权配置格式无效。"); }

// A grant may carry an expiry. Unreadable or absent expiries mean "permanent".
function expiry(value: Record<string, unknown>): { expiresAt?: number } {
  const { expiresAt } = value;
  if (expiresAt === undefined) return {};
  if (typeof expiresAt !== "number" || !Number.isFinite(expiresAt) || expiresAt <= 0) return invalid();
  return { expiresAt };
}

export function live(item: { expiresAt?: number }, now = Date.now()): boolean {
  return item.expiresAt === undefined || item.expiresAt > now;
}

function directory(value: unknown): DirectoryGrant {
  if (typeof value === "string" && isAbsolute(value)) return { path: value, read: true, write: false };
  if (value && typeof value === "object" && "path" in value && typeof value.path === "string"
    && isAbsolute(value.path) && "read" in value && typeof value.read === "boolean"
    && "write" in value && typeof value.write === "boolean") {
    return { path: value.path, read: value.read, write: value.write, ...expiry(value as Record<string, unknown>) };
  }
  return invalid();
}

export function normalizePattern(pattern: string): string {
  if (typeof pattern !== "string" || /[\r\n\0]/.test(pattern)) throw new Error("请输入单行命令模式。");
  const trimmed = pattern.trim().replace(/\s+/g, " ");
  if (!trimmed) throw new Error("请输入命令模式。");
  const tokens = trimmed.split(" ");
  if (tokens.some((token, i) => token.includes("*") && !(token === "*" && i === tokens.length - 1))) {
    throw new Error("请将通配符 * 作为最后一个独立参数，例如 git *。");
  }
  return trimmed;
}

function command(value: Record<string, unknown>): CommandRule {
  if (!value || typeof value.id !== "string") return invalid();
  if ((value.list === "allow" || value.list === "deny") && typeof value.pattern === "string") {
    return { id: value.id, list: value.list, pattern: normalizePattern(value.pattern), ...expiry(value) };
  }
  if ((value.list === undefined || value.list === "allow") && typeof value.program === "string" && isAbsolute(value.program)
    && typeof value.cwd === "string" && isAbsolute(value.cwd)
    && Array.isArray(value.args) && value.args.every(arg => typeof arg === "string")) {
    return { id: value.id, list: "allow", program: value.program, args: value.args, cwd: value.cwd, ...expiry(value) };
  }
  return invalid();
}

export async function readGrants(file: string): Promise<Grants> {
  let data: string;
  try {
    data = await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { directories: [], commands: [], ruleRequests: true };
    throw error;
  }
  const value = JSON.parse(data);
  if (!value || !Array.isArray(value.directories) || !Array.isArray(value.commands)) return invalid();
  const directOrigins = Array.isArray(value.directOrigins) ? value.directOrigins.filter((site: unknown) => typeof site === "string") : [];
  const now = Date.now();
  // Expired temporary grants are dropped on every read, so each MCP session sees them disappear.
  return {
    ...(directOrigins.length ? { directOrigins } : {}),
    directories: value.directories.map(directory).filter((dir: DirectoryGrant) => live(dir, now)),
    commands: value.commands.map(command).filter((rule: CommandRule) => live(rule, now)),
    // Requests are on unless the user turned them off; each one still needs a desktop confirmation.
    ruleRequests: value.ruleRequests !== false,
  };
}

/** Approvals the user did not mark permanent end with the desktop session that granted them. */
export function dropTemporary(grants: Grants): Grants {
  return {
    ...grants,
    directories: grants.directories.filter(dir => dir.expiresAt === undefined),
    commands: grants.commands.filter(rule => rule.expiresAt === undefined),
  };
}

export async function saveGrants(file: string, grants: Grants): Promise<void> {
  const temp = file + ".tmp";
  await writeFile(temp, JSON.stringify(grants, null, 2), { mode: 0o600 });
  await rename(temp, file);
}

export function addCommandRule(existing: CommandRule[], list: RuleList, input: string, expiresAt?: number): CommandRule[] {
  if (list !== "allow" && list !== "deny") throw new Error("请选择白名单或黑名单。");
  const pattern = normalizePattern(input);
  const index = existing.findIndex(rule => rule.list === list && "pattern" in rule && rule.pattern === pattern);
  if (index < 0) return [...existing, { list, pattern, id: randomUUID(), ...(expiresAt ? { expiresAt } : {}) }];
  // Never shorten a rule the user already granted; only widen it.
  const current = existing[index];
  if (current.expiresAt === undefined || (expiresAt !== undefined && expiresAt <= current.expiresAt)) return existing;
  return existing.map((rule, i) => {
    if (i !== index) return rule;
    const widened: CommandRule = { ...rule };
    if (expiresAt === undefined) delete widened.expiresAt;
    else widened.expiresAt = expiresAt;
    return widened;
  });
}

export function addDirectoryGrant(existing: DirectoryGrant[], grant: DirectoryGrant): DirectoryGrant[] {
  const current = existing.find(dir => dir.path === grant.path);
  if (!current) return [...existing, grant];
  const expiresAt = current.expiresAt === undefined || grant.expiresAt === undefined
    ? undefined : Math.max(current.expiresAt, grant.expiresAt);
  const merged: DirectoryGrant = {
    path: current.path,
    read: current.read || grant.read,
    write: current.write || grant.write,
    ...(expiresAt ? { expiresAt } : {}),
  };
  return existing.map(dir => dir.path === grant.path ? merged : dir);
}

// Evaluate an already-tokenized invocation without interpreting it in a shell.
export function programName(value: string): string {
  return process.platform === "win32" ? value.toLowerCase().replace(/\.exe$/, "") : value;
}

export function commandDecision(rules: CommandRule[], program: string, args: string[], cwd: string): "allow" | "deny" | "unmatched" {
  let allowed = false;
  for (const rule of rules) {
    if (!live(rule)) continue;
    if ("pattern" in rule) {
      const tokens = rule.pattern.split(" ");
      const wildcard = tokens.at(-1) === "*";
      if (wildcard) tokens.pop();
      const name = tokens.shift();
      if (name !== undefined) {
        const candidate = basename(name) === name ? basename(program) : program;
        if (programName(name) !== programName(candidate)) continue;
      }
      if ((!wildcard && tokens.length !== args.length) || !tokens.every((token, i) => args[i] === token)) continue;
    } else if (rule.program !== program || rule.cwd !== cwd || rule.args.length !== args.length
      || !rule.args.every((arg, i) => arg === args[i])) continue;
    if (rule.list === "deny") return "deny";
    allowed = true;
  }
  return allowed ? "allow" : "unmatched";
}

export function commandAllowed(rules: CommandRule[], program: string, args: string[], cwd: string): boolean {
  return commandDecision(rules, program, args, cwd) === "allow";
}
