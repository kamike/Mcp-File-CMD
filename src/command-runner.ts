import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { access, realpath, stat } from "node:fs/promises";
import { basename, delimiter, dirname, isAbsolute, join, relative, sep } from "node:path";
import type { Grants } from "./filesystem-status";
import { commandDecision } from "./grants";

interface Invocation { program: string; args: string[]; cwd: string }
export interface CommandApproval extends Invocation { executable: string; origin: string }
interface Target { file: string; prefix: string[] }
type Outcome = { state: "finished"; exitCode: number | null; stdout: string; stderr: string; error?: string };
interface Job { origin: string; done: Promise<Outcome>; outcome?: Outcome; completedAt?: number; stop: () => void }

function invocation(input: Record<string, unknown>): Invocation {
  const safe = (s: unknown, max: number): s is string => typeof s === "string" && s.length <= max
    && !/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/u.test(s);
  const { program, args, cwd } = input;
  if (!safe(program, 1024) || !program || (!isAbsolute(program) && (basename(program) !== program || program === "." || program === ".."))
    || !Array.isArray(args) || args.length > 128 || !args.every(arg => safe(arg, 8192))
    || !safe(cwd, 4096) || !isAbsolute(cwd)) throw new Error("请提供程序名、独立参数数组和绝对工作目录。");
  if (JSON.stringify(input).length > 12_000) throw new Error("命令过长，无法在桌面完整审阅。");
  return { program, args, cwd };
}

const searchPath = [...new Set([
  ...(process.env.PATH ?? "").split(delimiter),
  ...(process.platform === "darwin" ? ["/opt/homebrew/bin", "/usr/local/bin"] : []),
].filter(isAbsolute))].join(delimiter);

async function resolveProgram(program: string): Promise<Target> {
  const windows = process.platform === "win32";
  const candidates = isAbsolute(program) ? [program] : searchPath.split(delimiter).map(dir => join(dir, program));
  for (const candidate of candidates) {
    const file = windows && !candidate.toLowerCase().endsWith(".exe") ? candidate + ".exe" : candidate;
    try {
      await access(file, constants.X_OK);
      if ((await stat(file)).isFile()) return { file, prefix: [] };
    } catch { /* Continue searching the desktop process's executable path. */ }
    // Windows distributes npm as a cmd shim. Invoke the adjacent Node CLI directly.
    if (windows && /^(npm|npx)$/i.test(program)) {
      const bin = dirname(candidate);
      const node = join(bin, "node.exe");
      const script = join(bin, "node_modules", "npm", "bin", program.toLowerCase() + "-cli.js");
      try {
        if ((await stat(node)).isFile() && (await stat(script)).isFile()) return { file: node, prefix: [script] };
      } catch { /* Try the next Node installation. */ }
    }
  }
  throw new Error("在桌面应用的 PATH 中找不到可执行程序：" + program);
}

async function authorized(grants: Grants, command: Invocation, target: Target) {
  const { program, args, cwd } = command;
  const current = await realpath(cwd);
  if (cwd !== current || !(await stat(current)).isDirectory()) throw new Error("请使用实际存在的规范工作目录。");
  const exact = grants.commands.filter(rule => "pattern" in rule
    ? isAbsolute(rule.pattern.split(" ")[0]) : rule.program === program);
  const checks = [program, target.file, await realpath(target.file)].map(p => commandDecision(grants.commands, p, args, cwd));
  if (checks.includes("deny")) throw new Error("命中命令黑名单。");
  if (!checks.includes("allow") || (isAbsolute(program) && commandDecision(exact, program, args, cwd) !== "allow"))
    throw new Error("未匹配命令白名单。");
  const legacy = exact.some(rule => !("pattern" in rule) && commandDecision([rule], program, args, cwd) === "allow");
  if (legacy) return;
  for (const dir of grants.directories) {
    const part = relative(dir.path, cwd);
    if (dir.read && dir.write && part !== ".." && !part.startsWith(".." + sep) && !isAbsolute(part)
      && (await realpath(dir.path).catch(() => undefined)) === dir.path) return;
  }
  throw new Error("命令工作目录需要在桌面授权读写。");
}

export class CommandRunner {
  private jobs = new Map<string, Job>();
  private confirming = false;
  private stopped = false;

  constructor(private grants: () => Grants, private confirm: (command: CommandApproval) => Promise<boolean>) {}

  async run(origin: string, input: Record<string, unknown>) {
    for (const [id, job] of this.jobs) {
      if (job.completedAt && Date.now() - job.completedAt > 600_000) this.jobs.delete(id);
    }
    if (this.confirming || [...this.jobs.values()].some(job => !job.outcome)) throw new Error("请等待当前命令完成。");
    this.confirming = true;
    try {
      const command = invocation(input);
      const target = await resolveProgram(command.program);
      await authorized(this.grants(), command, target);
      if (!await this.confirm({ ...command, executable: target.file, origin })) throw new Error("用户已拒绝执行或确认已超时。");
      await authorized(this.grants(), command, target);
      if (this.stopped) throw new Error("桌面应用正在关闭。");
      const id = randomUUID();
      if (this.jobs.size >= 16) this.jobs.delete(this.jobs.keys().next().value!);
      const abort = new AbortController();
      const done = new Promise<Outcome>(resolve => {
        const child = execFile(target.file, [...target.prefix, ...command.args], {
          cwd: command.cwd, env: { ...process.env, PATH: searchPath }, shell: false, windowsHide: true,
          signal: abort.signal, timeout: 300_000, killSignal: "SIGKILL", maxBuffer: 256 * 1024, encoding: "utf8",
        }, (err, stdout, stderr) => resolve({ state: "finished", exitCode: err ? (typeof err.code === "number" ? err.code : null) : 0,
          stdout, stderr, ...(err && typeof err.code !== "number" ? { error: err.killed ? "命令超时或已停止。" : String(err.code ?? err.name) } : {}) }));
        child.stdin?.end();
      });
      const job: Job = { origin, done, stop: () => abort.abort() };
      this.jobs.set(id, job);
      void done.then(outcome => { job.outcome = outcome; job.completedAt = Date.now(); });
      return this.result(origin, id);
    } finally {
      this.confirming = false;
    }
  }

  async result(origin: string, id: unknown) {
    const job = typeof id === "string" ? this.jobs.get(id) : undefined;
    if (!job || job.origin !== origin) throw new Error("未找到此站点的命令任务。");
    if (job.outcome) return job.outcome;
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([job.done, new Promise(resolve => {
        timer = setTimeout(() => resolve({ state: "running", jobId: id }), 1500);
      })]);
    } finally { clearTimeout(timer); }
  }

  stop() {
    this.stopped = true;
    for (const job of this.jobs.values()) if (!job.outcome) job.stop();
  }
}
