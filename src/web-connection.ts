import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { localhostHostValidation, toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler, Server } from "@modelcontextprotocol/server";
import type { Filesystem } from "./filesystem";

import { approvalPath } from "./approval";
import { callCommandTool, commandTools, type CommandContext } from "./command-tools";

/** The loopback route the stdio MCP server posts permission requests to. */
export type ApprovalRoute = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

export const webUrl = "http://localhost:17329/mcp";
export const webOrigins = new Set([
  "https://chat.ai2save.com", "http://localhost:3080", "http://127.0.0.1:3080",
  "http://localhost:3091", "http://127.0.0.1:3091",
  ...(process.env.LIBRECHAT_WEB_ORIGINS ?? "").split(",").map(site => site.trim()).filter(Boolean),
]);

export async function startWebConnection(version: string, files: Filesystem,
  commands: (origin: string) => CommandContext, port = 17329, approval?: ApprovalRoute) {
  const validateHost = localhostHostValidation();
  function handler(origin: string) {
    // Browser-generated capabilities are unique per turn and scoped to this Origin.
    // Never expose control operations to the model in tools/list.
    const turns = new Map<string, { controller: AbortController; timer?: NodeJS.Timeout }>();
    function cancel(id: string) {
      const entry = turns.get(id) ?? { controller: new AbortController() };
      clearTimeout(entry.timer);
      entry.controller.abort();
      turns.set(id, entry);
      entry.timer = setTimeout(() => turns.delete(id), 2 * 60 * 60_000 + 60_000);
      entry.timer.unref();
    }
    function renew(id: string) {
      const entry = turns.get(id) ?? { controller: new AbortController() };
      entry.controller.signal.throwIfAborted();
      turns.set(id, entry);
      clearTimeout(entry.timer);
      entry.timer = setTimeout(() => cancel(id), 20_000);
      entry.timer.unref();
      return entry.controller.signal;
    }
    const mcp = createMcpHandler(() => {
      const server = new Server({ name: "mcp-file-cmd", version }, { capabilities: { tools: {} } });
      server.setRequestHandler("tools/list", async () => ({ tools: [...await files.listTools(), ...commandTools(commands(origin))] }));
      server.setRequestHandler("tools/call", async ({ params }) => {
        try {
          const turn = params._meta?.["librechat/turn"];
          if (turn !== undefined && (typeof turn !== "string" || !/^[a-f0-9-]{36}$/.test(turn))) {
            throw new Error("MCP-File-CMD 缺少有效的轮次标识。");
          }
          if (params.name === "librechat_cancel_turn" || params.name === "librechat_renew_turn") {
            if (!turn) throw new Error("缺少要取消或续期的桌面轮次。");
            if (params.name === "librechat_cancel_turn") cancel(turn);
            else {
              if (!turns.has(turn)) throw new Error("未找到待续期的桌面轮次。");
              renew(turn);
            }
            return { content: [{ type: "text", text: "accepted" }] };
          }
          const context = commands(origin);
          if (!context.grants.directOrigins?.includes(origin)) {
            // The settings probe expects a code; the chat bridge recognizes a pre-execution denial.
            const query = ["list_desktop_grants", "list_command_rules", "check_command_rule"].includes(params.name);
            const text = query ? "SITE_ACCESS_REQUIRED" : "用户未允许此站点调用本机工具。";
            return { isError: true, content: [{ type: "text", text }] };
          }
          const signal = turn ? renew(turn) : undefined;
          return await (callCommandTool(params.name, params.arguments ?? {}, context, signal)
            ?? files.callTool(params.name, params.arguments ?? {}, signal));
        } catch (error) {
          return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] };
        }
      });
      return server;
    });
    return { handle: toNodeHandler(mcp), close: () => {
      for (const entry of turns.values()) {
        clearTimeout(entry.timer);
        entry.controller.abort();
      }
      turns.clear();
      return mcp.close();
    } };
  }
  const handlers = new Map<string, ReturnType<typeof handler>>();
  const listener = createServer((req, res) => {
    if (!validateHost(req, res)) return;
    // The approval route serves only local processes holding the token: it refuses anything
    // carrying an Origin header and never answers with CORS headers, so no page can read it.
    if (req.url === approvalPath) {
      if (!approval) return void res.writeHead(404).end();
      return void approval(req, res).catch(() => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
    }
    const origin = req.headers.origin;
    if (!origin || !webOrigins.has(origin)) return void res.writeHead(403).end();
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Cache-Control", "no-store");
    if (req.url !== "/mcp") return void res.writeHead(404).end();
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Headers": "Content-Type, MCP-Protocol-Version, MCP-Method, MCP-Name",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Private-Network": "true",
      }).end();
      return;
    }
    if (req.method !== "POST") return void res.writeHead(405, { Allow: "POST, OPTIONS" }).end();
    let service = handlers.get(origin);
    if (!service) { service = handler(origin); handlers.set(origin, service); }
    void service.handle(req, res).catch(() => { if (!res.headersSent) res.writeHead(500); res.end(); });
  });
  try {
    await new Promise<void>((resolve, reject) => {
      listener.once("error", reject);
      listener.listen(port, "127.0.0.1", () => { listener.off("error", reject); resolve(); });
    });
  } catch (error) {
    await Promise.all([...handlers.values()].map(service => service.close()));
    throw error;
  }
  return {
    port: (listener.address() as import("node:net").AddressInfo).port,
    async stop() {
      const closed = new Promise<void>(resolve => listener.close(() => resolve()));
      listener.closeAllConnections();
      await closed;
      await Promise.all([...handlers.values()].map(service => service.close()));
    },
  };
}
