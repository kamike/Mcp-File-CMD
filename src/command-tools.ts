import type { Tool } from "@modelcontextprotocol/server";
import type { CommandRunner } from "./command-runner";
import { isAbsolute } from "node:path";
import type { AccessRequest, Grants, RequestOutcome, RuleList } from "./filesystem-status";
import { parseRequest, satisfied, summary } from "./access-review";
import { commandDecision } from "./grants";

export interface CommandContext {
  grants: Grants;
  execution?: { runner: CommandRunner; origin: string };
  request?: (request: AccessRequest, signal?: AbortSignal) => Promise<RequestOutcome>;
}

const desktopGrants: Tool = {
  name: "list_desktop_grants",
  description: "查看桌面端当前已授权的工作目录、各目录的读写权限，以及命令白名单和黑名单。",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
};
const query: Tool = {
  name: "list_command_rules",
  description: "查看本机当前命令白名单、黑名单及是否接受权限申请。涉及本机命令时先查看规则，黑名单优先。规则只描述权限。",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
};
const check: Tool = {
  name: "check_command_rule",
  description: "检查指定程序和参数匹配黑名单、白名单或尚未授权。程序和各参数分开传入，旧版规则还需要绝对工作目录。若缺少必要授权且桌面允许申请，可调用 request_command_rule。命中黑名单时停止。",
  inputSchema: { type: "object", required: ["program", "args"], additionalProperties: false,
    properties: { program: { type: "string" }, args: { type: "array", items: { type: "string" } }, cwd: { type: "string" } } },
};
const reason = {
  reason: { type: "string", maxLength: 1000, minLength: 10, description: "说明当前任务、用途及所需范围；不要只重复命令模式或路径。" },
};
const requestTool: Tool = {
  name: "request_command_rule",
  description: "向桌面用户申请添加一条命令规则。仅在当前任务确需缺失的权限或用户要求禁用命令时申请。优先用最具体的模式；仅末尾独立的 * 匹配任意后续参数。写明具体任务、为什么需要此范围；被拒绝后停止申请。只有用户在桌面确认后才会保存。白名单确认后永久生效，已有授权无需重复申请。",
  inputSchema: { type: "object", required: ["list", "pattern", "reason"], additionalProperties: false, properties: {
    list: { type: "string", enum: ["allow", "deny"], description: "allow 白名单，deny 黑名单" },
    pattern: { type: "string", maxLength: 256, description: "如 npm install *" },
    ...reason,
  } },
};
const requestDirectory: Tool = {
  name: "request_directory_access",
  description: "向桌面用户申请一个已存在目录的读取或写入权限。只申请当前任务真正需要的最小目录；授权会覆盖其全部子目录。用户可能改选其他目录或只给临时权限，申请通过后请重新查看已授权目录。被拒绝后停止申请。",
  inputSchema: { type: "object", required: ["path", "read", "write", "reason"], additionalProperties: false, properties: {
    path: { type: "string", maxLength: 4096, description: "目录的绝对路径，必须已存在" },
    read: { type: "boolean", description: "是否需要读取" },
    write: { type: "boolean", description: "是否需要写入" },
    ...reason,
  } },
};
const execute: Tool = {
  name: "run_command",
  description: "在用户电脑上执行当前任务需要的一条已授权命令。先用 check_command_rule 核对；黑名单优先。白名单命令直接执行，不会弹窗。未匹配时不执行，只有需要永久新增白名单时才调用 request_command_rule。cwd 是已授权读写目录的绝对路径；各参数逐项传入。返回 stdout、stderr 和 exitCode，若返回 running，请用 read_command_result 查询。",
  inputSchema: { ...check.inputSchema, required: ["program", "args", "cwd"] },
};
const output: Tool = {
  name: "read_command_result",
  description: "读取本次命令任务的状态和输出。状态为 running 时稍后再次查询同一 jobId。",
  inputSchema: { type: "object", required: ["jobId"], properties: { jobId: { type: "string" } }, additionalProperties: false },
};
export function commandTools(context: CommandContext) {
  const tools = [desktopGrants, query, check];
  if (context.execution) tools.push(execute, output);
  if (context.grants.ruleRequests && context.request) tools.push(requestTool, requestDirectory);
  return tools;
}

function text(value: string) { return { content: [{ type: "text" as const, text: value }] }; }

export function callCommandTool(name: string, args: Record<string, unknown>, context: CommandContext, signal?: AbortSignal) {
  const { commands, ruleRequests } = context.grants;
  switch (name) {
    case "list_desktop_grants":
    case "list_command_rules": {
      const rules = (list: RuleList) => commands.filter(rule => rule.list === list).map(rule =>
        "pattern" in rule ? rule.pattern : { program: rule.program, args: rule.args, cwd: rule.cwd });
      const directories = name === "list_desktop_grants" ? context.grants.directories.filter(dir => dir.read || dir.write) : undefined;
      return text(JSON.stringify({ directories, allow: rules("allow"), deny: rules("deny"), requestsEnabled: !!(ruleRequests && context.request) }, null, 2));
    }
    case "check_command_rule": {
      const { program, args: argv, cwd = "" } = args;
      if (typeof program !== "string" || !program.trim() || !Array.isArray(argv) || !argv.every(v => typeof v === "string")
        || typeof cwd !== "string" || (cwd && !isAbsolute(cwd))) throw new Error("请填写程序名、参数数组及可选的绝对工作目录。");
      return text(commandDecision(commands, program, argv, cwd));
    }
    case "run_command":
    case "read_command_result": {
      if (!context.execution) throw new Error("请通过桌面网页连接执行命令。");
      const { runner, origin } = context.execution;
      const result = name === "run_command" ? runner.run(origin, args, signal) : runner.result(origin, args.jobId);
      return result.then(value => text(JSON.stringify(value)));
    }
    case "request_command_rule":
    case "request_directory_access": {
      if (!ruleRequests || !context.request) throw new Error("桌面端已关闭权限申请，请由用户在桌面手动授权。");
      // The desktop validates every field again; this copy only gives the model immediate feedback.
      const request = parseRequest({ ...args, kind: name === "request_command_rule" ? "command" : "directory" });
      if (request.kind === "command" && request.list === "allow" && satisfied(context.grants, { ...request, list: "deny" })) {
        return text("命中命令黑名单。");
      }
      if (satisfied(context.grants, request)) return text("权限已存在，可直接使用：" + summary(request));
      return context.request(request, signal).then(outcome => text(outcome.message));
    }
  }
}
