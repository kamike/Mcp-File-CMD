import { realpath, stat } from "node:fs/promises";
import { join } from "node:path";
import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { Filesystem } from "./filesystem";
import { addCommandRule, readGrants, saveGrants } from "./grants";
import type { Dashboard, Grants, ModuleName, RuleList } from "./filesystem-status";
import { startWebConnection } from "./web-connection";

import { CommandRunner } from "./command-runner";
import type { RuleRequest } from "./command-tools";

let pendingRule: AbortController | undefined;
let activeWeb: Awaited<ReturnType<typeof startWebConnection>> | undefined;
let webError = "";
const sitePermissions = new Map<string, Promise<boolean>>();
function approveSite(origin: string): Promise<boolean> {
  let decision = sitePermissions.get(origin);
  if (!decision) {
    decision = dialog.showMessageBox(foregroundWindow(), {
      type: "question", buttons: ["拒绝", "允许"], defaultId: 0, cancelId: 0,
      title: "允许使用本机 MCP？",
      message: origin + " 希望在聊天中访问本机 MCP 工具。",
      detail: "允许后，该站点在本次桌面应用运行期间可以访问已授权的文件和命令规则。执行命令需要逐次确认。开启规则申请后，每条申请仍需单独确认。",
    }).then(({ response }) => response === 1);
    sitePermissions.set(origin, decision);
    void decision.then(allowed => { if (!allowed) sitePermissions.delete(origin); },
      () => sitePermissions.delete(origin));
  }
  return decision;
}
function foregroundWindow(): BrowserWindow {
  if (!window) createWindow();
  const parent = window!;
  if (parent.isMinimized()) parent.restore();
  parent.show();
  if (process.platform === "darwin") app.focus({ steal: true });
  parent.focus();
  return parent;
}

async function requestRule(origin: string, rule: RuleRequest): Promise<string> {
  if (!grants.ruleRequests || quitting) throw new Error("请在桌面手动添加规则。");
  if (pendingRule) throw new Error("另一条规则申请正在等待确认。");
  const pending = new AbortController();
  pendingRule = pending;
  const signal = AbortSignal.any([pending.signal, AbortSignal.timeout(40_000)]);
  try {
    const list = rule.list === "allow" ? "白名单" : "黑名单";
    const result = await dialog.showMessageBox(foregroundWindow(), {
      type: "question", title: "命令规则申请", message: "是否将以下规则加入" + list + "？",
      detail: ["申请来源：" + origin, "命令模式：" + rule.pattern, "申请原因：" + rule.reason].join("\n\n"),
      buttons: ["拒绝", "添加到" + list], defaultId: 0, cancelId: 0, signal,
    });
    if (result.response !== 1 || signal.aborted) return "申请已拒绝或超时。";
    return await serialize(async () => {
      if (quitting || signal.aborted || !grants.ruleRequests) throw new Error("申请已失效。");
      await update({ ...grants, commands: addCommandRule(grants.commands, rule.list, rule.pattern) });
      window?.webContents.send("grants:rules-changed");
      return "已批准并保存规则。";
    });
  } finally {
    pendingRule = undefined;
  }
}

const runner = new CommandRunner(() => grants, async command => {
  if (quitting) return false;
  const signal = AbortSignal.timeout(35_000);
  const result = await dialog.showMessageBox(foregroundWindow(), {
    type: "question", title: "本机命令执行", message: "允许本次执行 " + command.program + "？",
    detail: ["请求来源：" + command.origin, "工作目录：" + command.cwd, "程序路径：" + command.executable,
      "参数：" + JSON.stringify(command.args), "程序将使用当前系统用户的权限运行。"].join("\n\n"),
    buttons: ["拒绝", "运行一次"], defaultId: 0, cancelId: 0, signal,
  });
  return !quitting && !signal.aborted && result.response === 1;
});

async function listen(): Promise<void> {
  if (quitting) return;
  try {
    activeWeb = await startWebConnection(app.getVersion(), filesystem, approveSite, origin => ({
      grants, execution: { runner, origin }, request: rule => requestRule(origin, rule),
    }));
    webError = "";
  } catch (error) {
    webError = "无法开启本机 HTTP 服务：" + (error instanceof Error ? error.message : String(error));
    setTimeout(() => { if (!quitting) void serialize(listen); }, 3000).unref();
  }
}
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
    webError,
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
  if (!changedRoots && grants.ruleRequests === next.ruleRequests && JSON.stringify(grants.commands) === JSON.stringify(next.commands)) return snapshot();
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
  handle("grants:open-directory", async (path: string) => {
    if (!grants.directories.some(dir => dir.path === path) || await realpath(path) !== path || !(await stat(path)).isDirectory()) {
      throw new Error("目录已变化，请重新授权。");
    }
    const error = await shell.openPath(path);
    if (error) throw new Error(error);
  });
  handle("grants:set-rule-requests", async (enabled: boolean) => {
    if (typeof enabled !== "boolean") throw new Error("申请设置无效。");
    if (!enabled) pendingRule?.abort();
    return update({ ...grants, ruleRequests: enabled });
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
    void serialize(async () => {
      grants = await readGrants(configFile);
      await startFilesystem();
    }).catch(error => console.error("加载文件授权失败", error));
    void serialize(listen);
    installHandlers();
    createWindow();
    app.on("activate", () => { if (!window) createWindow(); });
  });
  app.on("window-all-closed", () => { /* Keep the HTTP listener available in the background. */ });
  app.on("before-quit", (event) => {
    if (quitting) return;
    event.preventDefault();
    quitting = true;
    runner.stop();
    pendingRule?.abort();
    void queue.then(async () => { await activeWeb?.stop(); await filesystem.stop(); }).finally(() => app.quit());
  });
}
