import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { FilesystemStatus } from "./filesystem-status";

export class Filesystem {
  private client?: Client;
  status: FilesystemStatus = { state: "paused" };

  async stop(): Promise<void> {
    if (this.client) await this.client.close();
    this.client = undefined;
    this.status = { state: "paused" };
  }

  async start(directories: string[], version: string): Promise<void> {
    if (!directories.length) return;
    try {
      const env = { ...getDefaultEnvironment(), ELECTRON_RUN_AS_NODE: "1" };
      const { stdout } = await promisify(execFile)(process.execPath, ["--version"], {
        env, timeout: 5_000, windowsHide: true,
      });
      const nodeVersion = stdout.trim();
      if (!/^v\d+\./.test(nodeVersion) || parseInt(nodeVersion.slice(1), 10) < 24) {
        throw new Error(`文件服务需要 Node.js 24 或以上，当前为 ${nodeVersion}。`);
      }
      const entry = join(dirname(require.resolve("@modelcontextprotocol/server-filesystem/package.json")), "dist", "index.js");
      const client = new Client({ name: "mcp-file-cmd", version });
      this.client = client;
      await client.connect(new StdioClientTransport({
        command: process.execPath, args: [entry, "--read-only", "--confine-roots", "--", ...directories], env,
      }), { timeout: 5_000 });
      const serverVersion = client.getServerVersion()?.version;
      if (!serverVersion) throw new Error("文件服务未报告版本。");
      this.status = { state: "ready", serverVersion, nodeVersion };
      client.onclose = () => {
        if (this.client === client) this.status = { state: "error", message: "文件服务连接已关闭。" };
      };
    } catch (error) {
      await this.stop();
      this.status = { state: "error", message: error instanceof Error ? error.message : String(error) };
    }
  }
}
