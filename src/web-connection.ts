import { createServer } from "node:http";
import { localhostHostValidation, toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler, Server } from "@modelcontextprotocol/server";
import type { Filesystem } from "./filesystem";

export const webUrl = "http://localhost:17329/mcp";
const origins = new Set([
  "https://chat.ai2save.com", "http://localhost:3080", "http://127.0.0.1:3080",
  "http://localhost:3091", "http://127.0.0.1:3091",
  ...(process.env.LIBRECHAT_WEB_ORIGINS ?? "").split(",").map(site => site.trim()).filter(Boolean),
]);

export async function startWebConnection(version: string, files: Filesystem, approve: (origin: string) => Promise<boolean>) {
  const validateHost = localhostHostValidation();
  function handler(origin: string) {
    const mcp = createMcpHandler(() => {
      const server = new Server({ name: "mcp-file-cmd", version }, { capabilities: { tools: {} } });
      server.setRequestHandler("tools/list", async () => ({ tools: await files.listTools() }));
      server.setRequestHandler("tools/call", async ({ params }) => {
        try {
          if (!await approve(origin)) throw new Error("用户未允许此站点调用文件工具。");
          return await files.callTool(params.name, params.arguments ?? {});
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
    const origin = req.headers.origin;
    if (!origin || !origins.has(origin)) return void res.writeHead(403).end();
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
    if (files.status.state === "error") return void res.writeHead(503).end();
    let service = handlers.get(origin);
    if (!service) { service = handler(origin); handlers.set(origin, service); }
    void service.handle(req, res).catch(() => { if (!res.headersSent) res.writeHead(500); res.end(); });
  });
  try {
    await new Promise<void>((resolve, reject) => {
      listener.once("error", reject);
      listener.listen(17329, "127.0.0.1", () => { listener.off("error", reject); resolve(); });
    });
  } catch (error) {
    await Promise.all([...handlers.values()].map(service => service.close()));
    throw error;
  }
  return {
    async stop() {
      const closed = new Promise<void>(resolve => listener.close(() => resolve()));
      listener.closeAllConnections();
      await closed;
      await Promise.all([...handlers.values()].map(service => service.close()));
    },
  };
}
