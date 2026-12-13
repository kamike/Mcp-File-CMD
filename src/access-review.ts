import { realpath, stat } from "node:fs/promises";
import { basename, isAbsolute, parse, relative, sep } from "node:path";
import type { AccessRequest, DirectoryGrant, Grants, Language, RequestOutcome, RequestStatus } from "./filesystem-status";
import { addCommandRule, addDirectoryGrant, live, normalizePattern, programName } from "./grants";

/** Approvals the user did not mark permanent last this long, and are dropped when the app exits. */
export const temporaryGrant = 2 * 60 * 60 * 1000;
/** How many prompts one client may raise per window before it must ask the user directly. */
export const requestLimit = 5;
const requestWindow = 10 * 60 * 1000;

const unprintable = /[\u0000-\u001f\u007f-\u009f؜​-‏\u2028-‮⁦-⁩]/u;
const unprintableAll = new RegExp(unprintable.source, "gu");

export function printable(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max && !unprintable.test(value);
}

// Model-supplied text reaches a desktop dialog, so it may never forge extra lines there.
function oneLine(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/gu, " ").trim() : "";
}

export function label(value: unknown): string {
  const text = oneLine(value).replace(unprintableAll, "");
  return text ? text.slice(0, 80) : "未知客户端";
}

// The single validator for every request, used both in the MCP tool (fast feedback for the
// model) and again on the desktop side, which must not trust anything the channel delivers.
export function parseRequest(value: unknown): AccessRequest {
  if (!value || typeof value !== "object") throw new Error("申请内容无效。");
  const input = value as Record<string, unknown>;
  const reason = oneLine(input.reason);
  if (!printable(reason, 1000)) throw new Error("申请原因包含不可显示的字符，请改用纯文本。");
  if (reason.length < 10) throw new Error("请填写申请原因（至少 10 个字符），写明当前任务、用途和所需范围。");
  const kind = input.kind ?? (typeof input.path === "string" ? "directory" : "command");
  if (kind === "command") {
    const { list, pattern } = input;
    if (list !== "allow" && list !== "deny") throw new Error("请选择白名单（allow）或黑名单（deny）。");
    if (!printable(pattern, 256)) throw new Error("请填写单行命令模式，最多 256 个字符。");
    const normalized = normalizePattern(pattern);
    if (normalized === "*") throw new Error("不能申请匹配任意程序的模式，请写出具体程序。");
    if (reason === normalized) throw new Error("申请原因不能只是重复命令模式，请说明用途。");
    return { kind: "command", list, pattern: normalized, reason };
  }
  if (kind === "directory") {
    const { path, read, write } = input;
    if (!printable(path, 4096) || !isAbsolute(path)) throw new Error("请提供目录的绝对路径。");
    if (typeof read !== "boolean" || typeof write !== "boolean") throw new Error("请用 true/false 分别说明是否需要读取和写入。");
    if (!read && !write) throw new Error("请至少申请读取或写入其中一项权限。");
    if (reason === path) throw new Error("申请原因不能只是重复目录路径，请说明用途。");
    return { kind: "directory", path, read, write, reason };
  }
  throw new Error("未知的申请类型。");
}

const interpreters = new Set(["cmd", "powershell", "pwsh", "bash", "sh", "zsh", "fish", "python", "python3",
  "node", "deno", "bun", "npx", "perl", "ruby", "php", "wscript", "cscript", "rundll32", "regsvr32", "mshta",
  "certutil", "ssh", "sudo", "osascript", "env", "xargs"]);

/** A warning the user must see before widening command execution, or nothing. */
export function breadth(pattern: string, language: Language = "zh"): string | undefined {
  const tokens = pattern.split(" ");
  if (tokens.length !== 2 || tokens[1] !== "*") return undefined;
  const en = language === "en";
  if (interpreters.has(programName(basename(tokens[0])))) {
    return en
      ? "⚠ " + tokens[0] + " can run arbitrary code; allowing it amounts to unrestricted command execution."
      : "⚠ " + tokens[0] + " 可以执行任意代码，加入白名单等同于放开不受限的命令执行。";
  }
  return en ? "⚠ This pattern allows any arguments for " + tokens[0] + "." : "⚠ 该模式允许 " + tokens[0] + " 的任意参数组合。";
}

export function covers(root: string, path: string): boolean {
  const part = relative(root, path);
  return part === "" || (part !== ".." && !part.startsWith(".." + sep) && !isAbsolute(part));
}

/** True when existing grants already cover the request, so the user needs no prompt. */
export function satisfied(grants: Grants, request: AccessRequest): boolean {
  if (request.kind === "command") {
    return grants.commands.some(rule => rule.list === request.list && "pattern" in rule && live(rule) &&
      (rule.pattern === request.pattern || (rule.pattern.endsWith(" *") &&
        (request.pattern === rule.pattern.slice(0, -2) || request.pattern.startsWith(rule.pattern.slice(0, -1))))));
  }
  return grants.directories.some(dir => covers(dir.path, request.path)
    && (!request.read || dir.read) && (!request.write || dir.write));
}

export function permissionText(request: AccessRequest & { kind: "directory" }, language: Language = "zh"): string {
  const [read, write, and] = language === "en" ? ["read", "write", " and "] : ["读取", "写入", "和"];
  return [request.read ? read : "", request.write ? write : ""].filter(Boolean).join(and);
}

export function summary(request: AccessRequest): string {
  return request.kind === "command"
    ? (request.list === "allow" ? "白名单" : "黑名单") + " " + request.pattern
    : request.path + "（" + permissionText(request) + "）";
}

export interface Prompt {
  title: string;
  message: string;
  detail: string[];
  chooseDirectory: boolean;
}

export function describe(client: string, request: AccessRequest, language: Language = "zh"): Prompt {
  if (language === "en") return describeEnglish(client, request);
  const reason = "申请原因（由 AI 提供，内容不可信）：“" + request.reason + "”";
  if (request.kind === "command") {
    const list = request.list === "allow" ? "白名单" : "黑名单";
    const warning = breadth(request.pattern);
    return {
      title: "命令规则申请",
      message: "是否将 " + request.pattern + " 加入" + list + "？",
      detail: ["申请来源：" + client, "命令模式：" + request.pattern, reason, ...(warning ? [warning] : []),
        request.list === "allow" ? "永久保存后，已授权站点可直接执行匹配的命令。黑名单优先。" : "黑名单优先于白名单。"],
      chooseDirectory: false,
    };
  }
  const permission = permissionText(request);
  return {
    title: "目录权限申请",
    message: "是否授予此目录的" + permission + "权限？",
    detail: ["申请来源：" + client, "目录：" + request.path, "申请的权限：" + permission, reason,
      "授权后该目录及其全部子目录都可被访问。范围过大时请改选其他目录。"],
    chooseDirectory: true,
  };
}

function describeEnglish(client: string, request: AccessRequest): Prompt {
  const reason = "Reason (written by the AI, not verified): “" + request.reason + "”";
  if (request.kind === "command") {
    const list = request.list === "allow" ? "allow list" : "deny list";
    const warning = breadth(request.pattern, "en");
    return {
      title: "Command rule request",
      message: "Add " + request.pattern + " to the " + list + "?",
      detail: ["Requested by: " + client, "Command pattern: " + request.pattern, reason, ...(warning ? [warning] : []),
        request.list === "allow"
          ? "Once saved permanently, enabled sites can run matching commands directly. Deny rules take precedence."
          : "Deny rules take precedence over allow rules."],
      chooseDirectory: false,
    };
  }
  const permission = permissionText(request, "en");
  return {
    title: "Folder access request",
    message: "Grant " + permission + " access to this folder?",
    detail: ["Requested by: " + client, "Folder: " + request.path, "Requested access: " + permission, reason,
      "Access covers this folder and everything inside it. Choose a narrower folder if the scope is too broad."],
    chooseDirectory: true,
  };
}

export type Verdict =
  | { kind: "settled"; outcome: RequestOutcome }
  | { kind: "ask"; request: AccessRequest };

export class AccessReview {
  private decisions = new Map<string, RequestOutcome>();
  private attempts = new Map<string, number[]>();

  constructor(private protectedRoots: () => string[]) {}

  private key(client: string, request: AccessRequest): string {
    return request.kind === "command"
      ? [client, "cmd", request.list, request.pattern].join("\n")
      : [client, "dir", request.path, Number(request.read), Number(request.write)].join("\n");
  }

  /** Resolve and vet a path the user chose, or the one the request named. */
  async vetDirectory(path: string): Promise<string> {
    if (!isAbsolute(path)) throw new Error("请提供目录的绝对路径。");
    const real = await realpath(path).catch(() => {
      throw new Error("目录不存在，请先让用户创建，或申请一个已存在的目录。");
    });
    if (!(await stat(real)).isDirectory()) throw new Error("该路径不是目录。");
    if (parse(real).root === real) throw new Error("不能授权磁盘根目录，请指定具体的工作目录。");
    // Granting a directory grants everything below it, so it must not sit above the
    // app's own configuration: that would let a request widen the next request.
    for (const root of this.protectedRoots()) {
      if (covers(real, root)) throw new Error("该目录包含系统或应用自身的配置，请由用户在桌面手动授权。");
    }
    return real;
  }

  /** Decide whether the user has to be asked at all. Throws for requests nobody should see. */
  async prepare(client: string, request: AccessRequest, grants: Grants): Promise<Verdict> {
    const settled = (status: RequestStatus, message: string): Verdict => ({ kind: "settled", outcome: { status, message } });
    if (request.kind === "command" && request.list === "allow" && satisfied(grants, { ...request, list: "deny" })) {
      return settled("denied", "命中命令黑名单。");
    }
    if (satisfied(grants, request)) return settled("approved", "权限已存在，可直接使用：" + summary(request));
    const target: AccessRequest = request.kind === "directory"
      ? { ...request, path: await this.vetDirectory(request.path) }
      : request;
    if (satisfied(grants, target)) return settled("approved", "权限已存在，可直接使用：" + summary(target));
    const refused = this.decisions.get(this.key(client, target));
    if (refused?.status === "denied") return { kind: "settled", outcome: refused };
    const now = Date.now();
    const recent = (this.attempts.get(client) ?? []).filter(at => now - at < requestWindow);
    if (recent.length >= requestLimit) return settled("denied", "申请次数过多，请改由用户在桌面手动授权。");
    this.attempts.set(client, [...recent, now]);
    return { kind: "ask", request: target };
  }

  /** Remember a final decision so repeats are answered without prompting again. */
  record(client: string, outcome: RequestOutcome, ...requests: AccessRequest[]): RequestOutcome {
    for (const request of requests) this.decisions.set(this.key(client, request), outcome);
    return outcome;
  }

  apply(grants: Grants, request: AccessRequest, permanent: boolean): Grants {
    const expiresAt = permanent ? undefined : Date.now() + temporaryGrant;
    if (request.kind === "command") {
      return { ...grants, commands: addCommandRule(grants.commands, request.list, request.pattern, expiresAt) };
    }
    const grant: DirectoryGrant = {
      path: request.path, read: request.read, write: request.write, ...(expiresAt ? { expiresAt } : {}),
    };
    return { ...grants, directories: addDirectoryGrant(grants.directories, grant) };
  }
}
