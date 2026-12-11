import { timingSafeEqual } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import type { AccessRequest, RequestEnvelope, RequestOutcome } from "./filesystem-status";
import { label, parseRequest } from "./access-review";

export const approvalPath = "/approval";
const unavailable = "桌面应用未在运行，或审批通道未开启，无法申请权限。"
  + "请让用户打开 Mcp-File-CMD 本机工具台后重试，或由用户手动授权。";

/**
 * A stdio MCP server is forked by the AI client, not by the desktop app, so it cannot show a
 * dialog. The desktop app publishes where its loopback approval route listens, next to the
 * grants file, and the stdio server posts requests there. The file is 0600 and short-lived.
 */
export function endpointFile(configFile: string): string {
  return join(dirname(configFile), "approval-endpoint.json");
}

export async function publishEndpoint(configFile: string, port: number, token: string): Promise<void> {
  const file = endpointFile(configFile);
  await writeFile(file + ".tmp", JSON.stringify({ port, token, pid: process.pid }), { mode: 0o600 });
  await rename(file + ".tmp", file);
}

export async function retractEndpoint(configFile: string): Promise<void> {
  await rm(endpointFile(configFile), { force: true });
  await rm(endpointFile(configFile) + ".tmp", { force: true });
}

export type Submit = (envelope: RequestEnvelope) => Promise<RequestOutcome>;

export function approvalRoute(token: string, submit: Submit) {
  return async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // No CORS headers are ever sent here. A page cannot read this response, and the token
    // header it would have to send is not CORS-safelisted, so its preflight lands here and
    // is refused. That leaves one reachable caller: a local process holding the token.
    const reply = (code: number, outcome: RequestOutcome) => {
      res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" })
        .end(JSON.stringify(outcome));
    };
    const refuse = (code: number, message: string) => reply(code, { status: "denied", message });
    if (req.method !== "POST") return refuse(405, "审批通道仅接受 POST。");
    if (req.headers.origin !== undefined) return refuse(403, "审批通道仅供本机 MCP 服务使用。");
    const offered = Buffer.from(String(req.headers["x-approval-token"] ?? ""), "utf8");
    const expected = Buffer.from(token, "utf8");
    if (offered.length !== expected.length || !timingSafeEqual(offered, expected)) {
      return refuse(403, "审批通道令牌无效，请重启桌面应用后重试。");
    }
    let body = "";
    try {
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 8 * 1024) return refuse(413, "申请内容过长，请缩短申请原因。");
      }
    } catch {
      return refuse(400, "读取申请内容失败。");
    }
    let envelope: RequestEnvelope;
    try {
      const value = JSON.parse(body) as { client?: unknown; request?: unknown };
      envelope = { client: label(value?.client), request: parseRequest(value?.request) };
    } catch (error) {
      return refuse(400, error instanceof Error ? error.message : "申请内容无效。");
    }
    try {
      reply(200, await submit(envelope));
    } catch (error) {
      refuse(400, error instanceof Error ? error.message : "申请失败。");
    }
  };
}

export function approvalClient(configFile: string, client: () => string) {
  const file = endpointFile(configFile);
  return async function submit(request: AccessRequest): Promise<RequestOutcome> {
    let endpoint: { port?: unknown; token?: unknown };
    try {
      endpoint = JSON.parse(await readFile(file, "utf8")) as { port?: unknown; token?: unknown };
    } catch {
      throw new Error(unavailable);
    }
    const { port, token } = endpoint;
    if (typeof port !== "number" || !Number.isInteger(port) || port <= 0
      || typeof token !== "string" || !token) throw new Error(unavailable);
    // Node's fetch sends no Origin header, which is exactly what the desktop route requires.
    const response = await fetch("http://127.0.0.1:" + port + approvalPath, {
      method: "POST",
      headers: { "content-type": "application/json", "x-approval-token": token },
      body: JSON.stringify({ client: client(), request }),
      signal: AbortSignal.timeout(25_000),
    }).catch(() => { throw new Error(unavailable); });
    const outcome = await response.json().catch(() => undefined) as RequestOutcome | undefined;
    if (!outcome || typeof outcome.message !== "string"
      || !["approved", "denied", "pending"].includes(outcome.status)) {
      throw new Error("桌面应用返回了无法识别的审批结果。");
    }
    if (!response.ok) throw new Error(outcome.message);
    return outcome;
  };
}
