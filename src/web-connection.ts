import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { localhostHostValidation, toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler, Server } from "@modelcontextprotocol/server";
import type { Filesystem } from "./filesystem";

export const webUrl = "http://localhost:17329/mcp";

export function siteOrigin(input: string): string {
  const url = URL.parse(input);
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      url.pathname !== "/" || url.search || url.hash) {
    throw new Error("请复制 LibreChat 面板显示的站点地址，只包含协议、主机和端口。");
  }
  return url.origin;
}

export async function startWebConnection(site: string, version: string, files: Filesystem) {
  const origin = siteOrigin(site);
  const token = randomBytes(32).toString("base64url");
  const info = { origin, url: webUrl, token, lastRequest: "尚未收到浏览器请求。" };
  const validateHost = localhostHostValidation();
  const mcp = createMcpHandler(() => {
    const server = new Server({ name: "mcp-file-cmd", version }, { capabilities: { tools: {} } });
    server.setRequestHandler("tools/list", async () => ({ tools: await files.listTools() }));
    return server;
  });
  const handle = toNodeHandler(mcp);
  const listener = createServer((req, res) => {
    if (!validateHost(req, res)) return;
    if (req.headers.origin !== origin) {
      info.lastRequest = "已拒绝站点 " + (req.headers.origin ?? "（缺少来源）") + "。请核对网页面板显示的站点地址。";
      res.writeHead(403).end();
      return;
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Cache-Control", "no-store");
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Headers": "Authorization, Content-Type, MCP-Protocol-Version, MCP-Method, MCP-Name",
        "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
        "Access-Control-Allow-Private-Network": "true",
      }).end();
      return;
    }
    if (req.url !== "/mcp") return void res.writeHead(404).end();
    if (req.headers.authorization !== `Bearer ${token}`) {
      info.lastRequest = "令牌无效。请重新复制当前令牌。";
      return void res.writeHead(401).end();
    }
    if (req.method !== "POST") return void res.writeHead(405, { Allow: "POST, OPTIONS" }).end();
    if (files.status.state === "error") {
      info.lastRequest = files.status.message;
      return void res.writeHead(503).end();
    }
    info.lastRequest = "已收到来自 " + origin + " 的 MCP 请求，令牌有效。";
    void handle(req, res).catch(() => { if (!res.headersSent) res.writeHead(500); res.end(); });
  });
  try {
    await new Promise<void>((resolve, reject) => {
      listener.once("error", reject);
      listener.listen(17329, "127.0.0.1", () => { listener.off("error", reject); resolve(); });
    });
  } catch (error) {
    await mcp.close();
    if ((error as NodeJS.ErrnoException).code === "EADDRINUSE") {
      throw new Error("端口 17329 已被占用。请关闭旧版适配脚本或占用此端口的服务，再启动网页连接。");
    }
    throw error;
  }
  return {
    info,
    async stop() {
      const closed = new Promise<void>(resolve => listener.close(() => resolve()));
      listener.closeAllConnections();
      await closed;
      await mcp.close();
    },
  };
}
