import { realpath } from "node:fs/promises";
import { join } from "node:path";
import { app, BrowserWindow, clipboard, dialog, ipcMain } from "electron";
import { Filesystem } from "./filesystem";
import { addCommandRule, readGrants, saveGrants } from "./grants";
import type { Dashboard, Grants, ModuleName, RuleList } from "./filesystem-status";
import { startWebConnection } from "./web-connection";

let activeWeb: Awaited<ReturnType<typeof startWebConnection>> | undefined;
const filesystem = new Filesystem();
let grants: Grants;
let configFile: string;
let queue: Promise<void> = Promise.resolve();
let quitting = false;
let window: BrowserWindow | undefined;

function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(operation);
  queue = result.then(() => {}, () => {});
  return result;
}

async function startFilesystem(): Promise<void> {
  await filesystem.start(grants.directories, app.getVersion());
}

function snapshot(): Dashboard {
  return {
    ...grants,
    web: activeWeb && { origin: activeWeb.info.origin, url: activeWeb.info.url, lastRequest: activeWeb.info.lastRequest },
    filesystem: filesystem.status,
    connection: {
      command: process.execPath,
      args: [join(__dirname, "stdio.js"), configFile],
      env: { ELECTRON_RUN_AS_NODE: "1" },
    },
  };
}

async function update(next: Grants): Promise<Dashboard> {
  const changedRoots = JSON.stringify(grants.directories) !== JSON.stringify(next.directories);
  if (!changedRoots && JSON.stringify(grants.commands) === JSON.stringify(next.commands)) return snapshot();
  if (changedRoots) await filesystem.stop();
  try {
    await saveGrants(configFile, next);
    grants = next;
  } finally {
    if (changedRoots) await startFilesystem();
  }
  return snapshot();
}

async function chooseDirectories(): Promise<string[]> {
  if (!window) return [];
  const result = await dialog.showOpenDialog(window, {
    title: "选择授权给文件 MCP 的目录",
    buttonLabel: "授权所选目录",
    properties: ["openDirectory", "multiSelections"],
  });
  if (result.canceled) return [];
  return Promise.all(result.filePaths.map((path) => realpath(path)));
}

function installHandlers(): void {
  // Serialize configuration writes and service restarts, including the initial load.
  const handle = (channel: string, action: (...args: any[]) => Promise<unknown>) => {
    ipcMain.handle(channel, (event, ...args) => {
      if (!window || event.senderFrame !== window.webContents.mainFrame || quitting) {
        throw new Error("设置窗口已关闭。");
      }
      return serialize(async () => {
        if (!grants) {
          grants = await readGrants(configFile);
          await startFilesystem();
        }
        return action(...args);
      });
    });
  };
  handle("grants:load", async () => snapshot());
  handle("grants:add-directories", async () => {
    const paths = new Set(await chooseDirectories());
    for (const dir of grants.directories) paths.delete(dir.path);
    const additions = [...paths].map(path => ({ path, read: true, write: true }));
    return update({ ...grants, directories: [...grants.directories, ...additions] });
  });
  handle("grants:set-permission", async (path: string, permission: "read" | "write", enabled: boolean) => {
    if ((permission !== "read" && permission !== "write") || typeof enabled !== "boolean"
      || !grants.directories.some(dir => dir.path === path)) throw new Error("目录权限无效。");
    return update({ ...grants, directories: grants.directories.map(dir =>
      dir.path === path ? { ...dir, [permission]: enabled } : dir) });
  });
  handle("grants:add-rule", async (list: RuleList, pattern: string) =>
    update({ ...grants, commands: addCommandRule(grants.commands, list, pattern) }));
  handle("grants:remove", async (module: ModuleName, ids: string[]) => {
    if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) throw new Error("选择无效。");
    const selected = new Set(ids);
    if (module === "files") return update({ ...grants, directories: grants.directories.filter((dir) => !selected.has(dir.path)) });
    if (module === "commands") return update({ ...grants, commands: grants.commands.filter((rule) => !selected.has(rule.id)) });
    throw new Error("未知的授权类型。");
  });
  handle("web:start", async (site: string) => {
    if (!activeWeb) activeWeb = await startWebConnection(site, app.getVersion(), filesystem);
    return snapshot();
  });
  handle("web:copy-token", async () => {
    if (!activeWeb) throw new Error("请先启动网页连接。");
    clipboard.writeText(activeWeb.info.token);
  });
  handle("web:stop", async () => {
    await activeWeb?.stop();
    activeWeb = undefined;
    return snapshot();
  });
  handle("filesystem:retry", async () => {
    await filesystem.stop();
    await startFilesystem();
    return snapshot();
  });
}

function createWindow(): void {
  window = new BrowserWindow({
    title: "本机工具台", width: 980, height: 690, minWidth: 620, minHeight: 490,
    show: false, backgroundColor: "#f6f8f7", autoHideMenuBar: true,
    webPreferences: { preload: join(__dirname, "preload.js"), contextIsolation: true, sandbox: true },
  });
  window.once("ready-to-show", () => window?.show());
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.on("closed", () => { window = undefined; });
  void window.loadFile(join(app.getAppPath(), "ui", "index.html")).catch((error) => {
    console.error("加载设置窗口失败", error);
    app.quit();
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (app.isReady() && !window) createWindow();
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  void app.whenReady().then(() => {
    configFile = join(app.getPath("userData"), "local-grants.json");
    installHandlers();
    createWindow();
    app.on("activate", () => { if (!window) createWindow(); });
  });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
  app.on("before-quit", (event) => {
    if (quitting) return;
    event.preventDefault();
    quitting = true;
    void queue.then(async () => { await activeWeb?.stop(); await filesystem.stop(); }).finally(() => app.quit());
  });
}
