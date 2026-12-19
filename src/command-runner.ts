import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { access, realpath, stat } from "node:fs/promises";
import { basename, delimiter, dirname, isAbsolute, join, relative, sep } from "node:path";
import type { Grants } from "./filesystem-status";
import { commandDecision, live } from "./grants";

interface Invocation { program: string; args: string[]; cwd: string }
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
  if (JSON.stringify(input).length > 12_000) throw new Error("命令过长。");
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
    if (live(dir) && dir.read && dir.write && part !== ".." && !part.startsWith(".." + sep) && !isAbsolute(part)
      && (await realpath(dir.path).catch(() => undefined)) === dir.path) return;
  }
  throw new Error("命令工作目录需要在桌面授权读写。");
}

export class CommandRunner {
  private jobs = new Map<string, Job>();
  private starting = false;
  private stopped = false;

  constructor(private grants: () => Grants) {}

  async run(origin: string, input: Record<string, unknown>, signal?: AbortSignal) {
    for (const [id, job] of this.jobs) {
      if (job.completedAt && Date.now() - job.completedAt > 600_000) this.jobs.delete(id);
    }
    if (this.starting || [...this.jobs.values()].some(job => !job.outcome)) throw new Error("请等待当前命令完成。");
    this.starting = true;
    try {
      const command = invocation(input);
      const grants = this.grants();
      const target = await resolveProgram(command.program);
      await authorized(grants, command, target);
      if (grants !== this.grants()) throw new Error("命令授权已变更，请重新检查规则。");
      if (this.stopped) throw new Error("桌面应用正在关闭。");
      const id = randomUUID();
      if (this.jobs.size >= 16) this.jobs.delete(this.jobs.keys().next().value!);
      signal?.throwIfAborted();
      const windows = process.platform === "win32";
      const child = spawn(target.file, [...target.prefix, ...command.args], {
        cwd: command.cwd, env: { ...process.env, PATH: searchPath }, shell: false, windowsHide: true,
        detached: !windows, stdio: ["ignore", "pipe", "pipe"],
      });
      let error: string | undefined;
      const stop = (reason = "命令已收到取消请求。") => {
        if (!child.pid || error) return;
        error = reason;
        if (windows) {
          execFile("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true },
            err => { if (err && child.exitCode === null) child.kill("SIGKILL"); });
        } else {
          try { process.kill(-child.pid, "SIGKILL"); }
          catch (err) { if ((err as NodeJS.ErrnoException).code !== "ESRCH") error = String(err); }
        }
      };
      const abort = () => stop();
      signal?.addEventListener("abort", abort, { once: true });
      const timeout = setTimeout(() => stop("命令超时，已请求终止进程组。"), 300_000);
      const done = new Promise<Outcome>(resolve => {
        const stdout: Buffer[] = [], stderr: Buffer[] = [];
        let bytes = 0;
        for (const [stream, chunks] of [[child.stdout, stdout], [child.stderr, stderr]] as const) {
          stream.on("data", (data: Buffer) => {
            bytes += data.length;
            if (bytes > 512 * 1024) stop("命令输出超过 512 KiB，已请求终止。");
            else chunks.push(data);
          });
        }
        child.on("error", err => { error = err.message; });
        child.once("close", exitCode => {
          clearTimeout(timeout);
          signal?.removeEventListener("abort", abort);
          resolve({ state: "finished", exitCode, stdout: Buffer.concat(stdout).toString(),
            stderr: Buffer.concat(stderr).toString(), ...(error && { error }) });
        });
      });
      const job: Job = { origin, done, stop };
      this.jobs.set(id, job);
      void done.then(outcome => { job.outcome = outcome; job.completedAt = Date.now(); });
      return this.result(origin, id);
    } finally {
      this.starting = false;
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
