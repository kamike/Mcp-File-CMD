import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { app, BrowserWindow, ipcMain } from "electron";
import type { FilesystemStatus } from "./filesystem-status";

const client = new Client({ name: "mcp-file-cmd-demo", version: app.getVersion() });
const startup = new AbortController();
let closing: Promise<void> | undefined;
let quitting = false;

function closeFilesystem(): Promise<void> {
  closing ??= client.close().catch((error: unknown) => {
    console.error("关闭 Filesystem MCP 失败", error);
  });
  return closing;
}

async function checkFilesystem(): Promise<FilesystemStatus> {
  try {
    const sampleDirectory = join(app.getAppPath(), "demo-files");
    const packageDirectory = dirname(require.resolve("@modelcontextprotocol/server-filesystem/package.json"));
    const entry = join(packageDirectory, "dist", "index.js");
    const env = { ...getDefaultEnvironment(), ELECTRON_RUN_AS_NODE: "1" };
    const signal = startup.signal;
    const { stdout } = await promisify(execFile)(process.execPath, ["--version"], {
      env,
      signal,
      timeout: 5_000,
      windowsHide: true,
    });
    const nodeVersion = stdout.trim();
    const majorVersion = /^v(\d+)\./.exec(nodeVersion)?.[1];
    if (!majorVersion || Number(majorVersion) < 24) {
      throw new Error(`Filesystem MCP 需要 Node.js 24 或以上，子进程报告 ${nodeVersion || "未知版本"}。`);
    }

    signal.throwIfAborted();
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: [entry, "--read-only", "--confine-roots", "--", sampleDirectory],
      env,
      cwd: sampleDirectory,
    }), { signal, timeout: 5_000 });

    const result = await client.callTool({
      name: "read_text_file",
      arguments: { path: join(sampleDirectory, "hello.txt") },
    }, { signal, timeout: 5_000 });
    const content = result.content.find((item) => item.type === "text");
    if (result.isError || !content) {
      throw new Error(content?.text ?? "Filesystem MCP 未返回样例文件内容。");
    }

    const serverVersion = client.getServerVersion()?.version;
    if (!serverVersion) {
      throw new Error("Filesystem MCP 未报告服务版本。");
    }

    console.info(`Filesystem MCP ${serverVersion} · Node.js ${nodeVersion} · 已读取 demo-files/hello.txt`);
    return { state: "ready", nodeVersion, serverVersion, sample: content.text.trimEnd() };
  } catch (error) {
    await closeFilesystem();
    const message = error instanceof Error ? error.message : String(error);
    if (!startup.signal.aborted) console.error("Filesystem MCP 启动检查失败", message);
    return { state: "error", message };
  }
}

function createWindow(): void {
  const window = new BrowserWindow({
    title: "Filesystem MCP",
    width: 660,
    height: 470,
    minWidth: 360,
    minHeight: 400,
    show: false,
    backgroundColor: "#f3f5f4",
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
    },
  });
  window.once("ready-to-show", () => window.show());
  void window.loadFile(join(app.getAppPath(), "ui", "index.html")).catch((error: unknown) => {
    console.error("加载桌面窗口失败", error);
    app.quit();
  });
}

void app.whenReady().then(() => {
  const status = checkFilesystem();
  ipcMain.handle("filesystem:startup-status", () => status);
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", (event) => {
  if (quitting) return;
  event.preventDefault();
  quitting = true;
  startup.abort();
  void closeFilesystem().finally(() => app.quit());
});
