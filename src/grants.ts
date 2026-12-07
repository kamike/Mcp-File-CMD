import { constants } from "node:fs";
import { access, readFile, realpath, rename, stat, writeFile } from "node:fs/promises";
import { delimiter, isAbsolute, join } from "node:path";
import { randomUUID } from "node:crypto";
import type { CommandPreset, CommandRule, Grants } from "./filesystem-status";

function isCommand(value: unknown): value is CommandRule {
  if (!value || typeof value !== "object") return false;
  const rule = value as Partial<CommandRule>;
  return typeof rule.id === "string" && typeof rule.key === "string" && typeof rule.name === "string"
    && typeof rule.program === "string" && isAbsolute(rule.program)
    && typeof rule.cwd === "string" && isAbsolute(rule.cwd)
    && Array.isArray(rule.args) && rule.args.every((arg) => typeof arg === "string");
}

export async function readGrants(file: string): Promise<Grants> {
  let data: string;
  try {
    data = await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { directories: [], commands: [] };
    throw error;
  }
  const value = JSON.parse(data);
  if (!value || !Array.isArray(value.directories)
    || !value.directories.every((path: unknown) => typeof path === "string" && isAbsolute(path))
    || !Array.isArray(value.commands) || !value.commands.every(isCommand)) {
    throw new Error("本机授权配置格式无效。");
  }
  return { directories: value.directories, commands: value.commands };
}

export async function saveGrants(file: string, grants: Grants): Promise<void> {
  const temp = file + ".tmp";
  await writeFile(temp, JSON.stringify(grants, null, 2), { mode: 0o600 });
  await rename(temp, file);
}

async function findProgram(name: string): Promise<string | undefined> {
  const binary = process.platform === "win32" ? name + ".exe" : name;
  for (const directory of (process.env.PATH ?? "").split(delimiter).filter(isAbsolute)) {
    const path = join(directory, binary);
    try {
      await access(path, constants.X_OK);
      if ((await stat(path)).isFile()) return await realpath(path);
    } catch {
      continue;
    }
  }
}

export async function commandPresets(): Promise<CommandPreset[]> {
  const [git, whoami] = await Promise.all([findProgram("git"), findProgram("whoami")]);
  const presets: CommandPreset[] = [];
  if (git) {
    presets.push({ key: "git-status", name: "查看仓库状态", program: git, args: ["status", "--short"] },
      { key: "git-branch", name: "查看当前分支", program: git, args: ["branch", "--show-current"] });
  }
  if (whoami) presets.push({ key: "whoami", name: "查看当前用户", program: whoami, args: [] });
  return presets;
}

export function addRules(existing: CommandRule[], presets: CommandPreset[], cwd: string): CommandRule[] {
  const rules = [...existing];
  for (const preset of presets) {
    if (rules.some((rule) => rule.program === preset.program && rule.cwd === cwd
      && JSON.stringify(rule.args) === JSON.stringify(preset.args))) continue;
    rules.push({ ...preset, cwd, id: randomUUID() });
  }
  return rules;
}
