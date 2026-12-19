import { execFile } from "node:child_process";
import { realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { DirectoryGrant, FilesystemStatus } from "./filesystem-status";

type Access = "read" | "write" | "both";
const readTools = new Set(["read_file", "read_text_file", "read_media_file", "read_multiple_files",
  "list_directory", "list_directory_with_sizes", "directory_tree", "search_files", "get_file_info", "list_allowed_directories"]);
const writeTools = new Set(["write_file", "append_file", "create_directory"]);
const combinedTools = new Set(["edit_file", "copy_file", "move_file"]);

function covers(root: string, path: string): boolean {
  const part = relative(root, path);
  return part !== ".." && !part.startsWith(".." + sep) && !isAbsolute(part);
}

export class Filesystem {
  private routes = new Map<Access, Client>();
  private clients = new Set<Client>();
  status: FilesystemStatus = { state: "paused" };

  async stop(): Promise<void> {
    this.routes.clear();
    await Promise.all([...this.clients].map(client => client.close()));
    this.clients.clear();
    this.status = { state: "paused" };
  }

  private route(name: string) {
    const access = readTools.has(name) ? "read" : writeTools.has(name) ? "write" : combinedTools.has(name) ? "both" : undefined;
    return access && this.routes.get(access);
  }

  async listTools() {
    const lists = await Promise.all([...this.clients].map(async client => {
      const { tools } = await client.listTools();
      return tools.filter(tool => this.route(tool.name) === client);
    }));
    return lists.flat();
  }

  // The operation selects a root-confined session. In particular edits that
  // return a diff cannot disclose content from a write-only grant.
  callTool(name: string, args: Record<string, unknown>, signal?: AbortSignal) {
    const client = this.route(name);
    if (this.status.state !== "ready" || !client) throw new Error("未授权此文件操作。");
    return client.callTool({ name, arguments: args }, { signal });
  }

  async start(directories: DirectoryGrant[], version: string): Promise<void> {
    const read = directories.filter(dir => dir.read).map(dir => dir.path);
    const write = directories.filter(dir => dir.write).map(dir => dir.path);
    if (!read.length && !write.length) return;
    const both = directories.filter(dir => (dir.read || dir.write)
      && read.some(root => covers(root, dir.path)) && write.some(root => covers(root, dir.path))).map(dir => dir.path);
    try {
      for (const { path, read, write } of directories) {
        if (!read && !write) continue;
        if (await realpath(path) !== path || !(await stat(path)).isDirectory()) {
          throw new Error(`目录位置已变化，请移除后重新授权：${path}`);
        }
      }
      const env = { ...getDefaultEnvironment(), ELECTRON_RUN_AS_NODE: "1" };
      const { stdout } = await promisify(execFile)(process.execPath, ["--version"], {
        env, timeout: 5_000, windowsHide: true,
      });
      const nodeVersion = stdout.trim();
      if (!/^v\d+\./.test(nodeVersion) || parseInt(nodeVersion.slice(1), 10) < 24) {
        throw new Error(`文件服务需要 Node.js 24 或以上，当前为 ${nodeVersion}。`);
      }
      const entry = join(dirname(require.resolve("@modelcontextprotocol/server-filesystem/package.json")), "dist", "index.js");
      const sessions = new Map<string, Client>();
      let serverVersion: string | undefined;
      // Start writable sessions first so identical root sets can share one process.
      for (const [access, roots] of [["write", write], ["both", both], ["read", read]] as const) {
        if (!roots.length) continue;
        const key = JSON.stringify(roots);
        let client = sessions.get(key);
        if (!client) {
          client = new Client({ name: "mcp-file-cmd", version });
          this.clients.add(client);
          const flags = access === "read" ? ["--read-only", "--confine-roots"] : ["--confine-roots"];
          await client.connect(new StdioClientTransport({
            command: process.execPath, args: [entry, ...flags, "--", ...roots], env,
          }), { timeout: 5_000 });
          serverVersion = client.getServerVersion()?.version;
          if (!serverVersion) throw new Error("文件服务未报告版本。");
          sessions.set(key, client);
          client.onclose = () => { this.status = { state: "error", message: "文件服务连接已关闭。" }; };
        }
        this.routes.set(access, client);
      }
      this.status = { state: "ready", serverVersion: serverVersion!, nodeVersion };
    } catch (error) {
      await this.stop();
      this.status = { state: "error", message: error instanceof Error ? error.message : String(error) };
    }
  }
}
