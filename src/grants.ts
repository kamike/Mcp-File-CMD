import { readFile, rename, writeFile } from "node:fs/promises";
import { basename, isAbsolute } from "node:path";
import { randomUUID } from "node:crypto";
import type { CommandRule, DirectoryGrant, Grants, RuleList } from "./filesystem-status";

function invalid(): never { throw new Error("本机授权配置格式无效。"); }

function directory(value: unknown): DirectoryGrant {
  if (typeof value === "string" && isAbsolute(value)) return { path: value, read: true, write: false };
  if (value && typeof value === "object" && "path" in value && typeof value.path === "string"
    && isAbsolute(value.path) && "read" in value && typeof value.read === "boolean"
    && "write" in value && typeof value.write === "boolean") {
    return { path: value.path, read: value.read, write: value.write };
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
    return { id: value.id, list: value.list, pattern: normalizePattern(value.pattern) };
  }
  if ((value.list === undefined || value.list === "allow") && typeof value.program === "string" && isAbsolute(value.program)
    && typeof value.cwd === "string" && isAbsolute(value.cwd)
    && Array.isArray(value.args) && value.args.every(arg => typeof arg === "string")) {
    return { id: value.id, list: "allow", program: value.program, args: value.args, cwd: value.cwd };
  }
  return invalid();
}

export async function readGrants(file: string): Promise<Grants> {
  let data: string;
  try {
    data = await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { directories: [], commands: [], ruleRequests: false };
    throw error;
  }
  const value = JSON.parse(data);
  if (!value || !Array.isArray(value.directories) || !Array.isArray(value.commands)) return invalid();
  const directOrigins = Array.isArray(value.directOrigins) ? value.directOrigins.filter((site: unknown) => typeof site === "string") : [];
  return { ...(directOrigins.length ? { directOrigins } : {}), directories: value.directories.map(directory), commands: value.commands.map(command), ruleRequests: value.ruleRequests === true };
}

export async function saveGrants(file: string, grants: Grants): Promise<void> {
  const temp = file + ".tmp";
  await writeFile(temp, JSON.stringify(grants, null, 2), { mode: 0o600 });
  await rename(temp, file);
}

export function addCommandRule(existing: CommandRule[], list: RuleList, input: string): CommandRule[] {
  if (list !== "allow" && list !== "deny") throw new Error("请选择白名单或黑名单。");
  const pattern = normalizePattern(input);
  if (existing.some(rule => rule.list === list && "pattern" in rule && rule.pattern === pattern)) return existing;
  return [...existing, { list, pattern, id: randomUUID() }];
}

// Evaluate an already-tokenized invocation without interpreting it in a shell.
function programName(value: string): string {
  return process.platform === "win32" ? value.toLowerCase().replace(/\.exe$/, "") : value;
}

export function commandDecision(rules: CommandRule[], program: string, args: string[], cwd: string): "allow" | "deny" | "unmatched" {
  let allowed = false;
  for (const rule of rules) {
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
