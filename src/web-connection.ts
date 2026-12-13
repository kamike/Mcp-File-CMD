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
    const mcp = createMcpHandler(() => {
      const server = new Server({ name: "mcp-file-cmd", version }, { capabilities: { tools: {} } });
      server.setRequestHandler("tools/list", async () => ({ tools: [...await files.listTools(), ...commandTools(commands(origin))] }));
      server.setRequestHandler("tools/call", async ({ params }) => {
        try {
          const context = commands(origin);
          if (!context.grants.directOrigins?.includes(origin)) {
            // The settings probe expects a code; the chat bridge recognizes a pre-execution denial.
            const query = ["list_desktop_grants", "list_command_rules", "check_command_rule"].includes(params.name);
            const text = query ? "SITE_ACCESS_REQUIRED" : "用户未允许此站点调用本机工具。";
            return { isError: true, content: [{ type: "text", text }] };
          }
          return await (callCommandTool(params.name, params.arguments ?? {}, context) ?? files.callTool(params.name, params.arguments ?? {}));
        } catch (error) {
          return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] };
        }
      });
      return server;
    });
    return { handle: toNodeHandler(mcp), close: () => mcp.close() };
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
