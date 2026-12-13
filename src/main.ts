import { randomBytes } from "node:crypto";
import { realpath, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { app, BrowserWindow, dialog, ipcMain, Menu, net, shell, Tray } from "electron";
import { Filesystem } from "./filesystem";
import { addCommandRule, dropTemporary, readGrants, saveGrants } from "./grants";
import type { AccessRequest, Dashboard, Grants, Language, ModuleName, RequestOutcome, RuleList } from "./filesystem-status";
import { desktopText, isLanguage, readLanguage, saveLanguage } from "./locale";
import { startWebConnection, webOrigins } from "./web-connection";

import { AccessReview, describe, summary, temporaryGrant } from "./access-review";
import { approvalRoute, publishEndpoint, retractEndpoint } from "./approval";
import { CommandRunner } from "./command-runner";
import { fetchLatestRelease, releasesPage } from "./update-check";

let pendingRequest: AbortController | undefined;
// The token only ever travels through a 0600 file next to the grants, on this machine.
const approvalToken = randomBytes(32).toString("hex");
// Granting a directory grants everything below it, so the app's own files stay off limits.
const review = new AccessReview(() => [app.getPath("userData"), app.getPath("appData"),
  app.getAppPath(), dirname(process.execPath)]);
const temporaryHours = Math.round(temporaryGrant / 3_600_000);
// The interface language for the dashboard, tray and desktop dialogs. Tool replies to AI stay unchanged.
let language: Language = "zh";
let preferencesFile: string;
const text = () => desktopText[language];
let activeWeb: Awaited<ReturnType<typeof startWebConnection>> | undefined;
let webError = "";
const sitePermissions = new Map<string, Promise<boolean>>();
function approveSite(origin: string): Promise<boolean> {
  if (quitting) return Promise.resolve(false);
  if (grants.directOrigins?.includes(origin)) return Promise.resolve(true);
  let decision = sitePermissions.get(origin);
  if (!decision) {
    const t = text();
    decision = dialog.showMessageBox(foregroundWindow(), {
      type: "question", buttons: [t.deny, t.allow], defaultId: 0, cancelId: 0, signal: shutdown.signal,
      title: t.siteTitle,
      message: t.siteMessage(origin),
      detail: t.siteDetail,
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

async function chooseDirectory(defaultPath: string): Promise<string | undefined> {
  const result = await dialog.showOpenDialog(foregroundWindow(), {
    title: text().chooseDirectory, buttonLabel: text().authorizeSelected, defaultPath,
    properties: ["openDirectory"],
  });
  return result.canceled ? undefined : result.filePaths[0];
}

// One permission request from one AI client: shown here, decided by the user, never by the model.
async function requestAccess(client: string, request: AccessRequest): Promise<RequestOutcome> {
  if (!grants.ruleRequests || quitting) throw new Error("桌面端未开启权限申请，请由用户在桌面手动授权。");
  if (pendingRequest) throw new Error("另一条权限申请正在等待确认，请稍后重试。");
  const verdict = await review.prepare(client, request, grants);
  if (verdict.kind === "settled") return verdict.outcome;
  let target = verdict.request;
  const prompt = describe(client, target, language);
  const t = text();
  const pending = new AbortController();
  pendingRequest = pending;
  try {
    const signal = AbortSignal.any([pending.signal, shutdown.signal, AbortSignal.timeout(40_000)]);
    const result = await dialog.showMessageBox(foregroundWindow(), {
      type: "question", title: prompt.title, message: prompt.message,
      detail: [...prompt.detail, t.temporaryNote(temporaryHours)].join("\n\n"),
      buttons: prompt.chooseDirectory ? [t.deny, t.chooseOther, t.allow] : [t.deny, t.allow],
      defaultId: 0, cancelId: 0, signal,
      checkboxLabel: t.keepGrant, checkboxChecked: false,
    });
    const refusal = { status: "denied" as const, message: "用户已拒绝此申请，请改由用户在桌面手动授权。" };
    if (signal.aborted) return { status: "denied", message: "申请已超时，请让用户在桌面处理后重试。" };
    if (result.response === 0) return review.record(client, refusal, request, target);
    if (prompt.chooseDirectory && result.response === 1) {
      if (target.kind !== "directory") throw new Error("申请已失效。");
      const chosen = await chooseDirectory(target.path);
      if (!chosen) return review.record(client, refusal, request, target);
      target = { ...target, path: await review.vetDirectory(chosen) };
    }
    const permanent = result.checkboxChecked;
    return await serialize(async () => {
      if (quitting || signal.aborted || !grants.ruleRequests) throw new Error("申请已失效，请让用户在桌面重新处理。");
      await update(review.apply(grants, target, permanent));
      window?.webContents.send("grants:rules-changed");
      const scope = permanent ? "已永久保存" : "已临时授权 " + temporaryHours + " 小时";
      return review.record(client, { status: "approved", message: scope + "：" + summary(target) }, request, target);
    });
  } finally {
    pendingRequest = undefined;
  }
}

const runner = new CommandRunner(() => grants, async command => {
  if (quitting) return false;
  if (grants.directOrigins?.includes(command.origin)) return true;
  const signal = AbortSignal.any([shutdown.signal, AbortSignal.timeout(35_000)]);
  const t = text();
  const result = await dialog.showMessageBox(foregroundWindow(), {
    type: "question", title: t.runTitle, message: t.runMessage(command.program),
    detail: [t.runOrigin + command.origin, t.runCwd + command.cwd, t.runProgram + command.executable,
      t.runArgs + JSON.stringify(command.args), t.runWarning].join("\n\n"),
    buttons: [t.deny, t.runOnce], defaultId: 0, cancelId: 0, signal,
  });
  return !quitting && !signal.aborted && result.response === 1;
});

async function listen(): Promise<void> {
  if (quitting) return;
  try {
    activeWeb = await startWebConnection(app.getVersion(), filesystem, approveSite, origin => ({
      grants, execution: { runner, origin }, request: request => requestAccess(origin, request),
    }), 17329, approvalRoute(approvalToken, ({ client, request }) => requestAccess(client, request)));
    // A stdio server started by another client finds the route through this file.
    await publishEndpoint(configFile, activeWeb.port, approvalToken);
    webError = "";
  } catch (error) {
    await retractEndpoint(configFile).catch(() => {});
    await activeWeb?.stop().catch(() => {});
    activeWeb = undefined;
    webError = "无法开启本机 HTTP 服务：" + (error instanceof Error ? error.message : String(error));
    setTimeout(() => { if (!quitting) void serialize(listen); }, 3000).unref();
  }
}
const filesystem = new Filesystem();
let grants: Grants;
let configFile: string;
// Only a page the update check itself returned is ever opened in the browser.
let releaseUrl = releasesPage;
let queue: Promise<void> = Promise.resolve();
let quitting = false;
const shutdown = new AbortController();
let window: BrowserWindow | undefined;
let tray: Tray | undefined;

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
    webError, webOrigins: [...webOrigins],
    appVersion: app.getVersion(),
    language,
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
  if (!changedRoots && JSON.stringify(grants.directOrigins) === JSON.stringify(next.directOrigins) && grants.ruleRequests === next.ruleRequests && JSON.stringify(grants.commands) === JSON.stringify(next.commands)) return snapshot();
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
    title: text().chooseDirectories,
    buttonLabel: text().authorizeSelected,
    properties: ["openDirectory", "multiSelections"],
  });
  if (result.canceled) return [];
  return Promise.all(result.filePaths.map((path) => realpath(path)));
}

function installHandlers(): void {
  ipcMain.on("app:quit", event => {
    if (window && event.senderFrame === window.webContents.mainFrame) app.quit();
  });
  // Requests that touch neither the grants file nor the file service need no queue.
  const direct = (channel: string, action: (...args: any[]) => Promise<unknown>) => {
    ipcMain.handle(channel, (event, ...args) => {
      if (!window || event.senderFrame !== window.webContents.mainFrame || quitting) {
        throw new Error("设置窗口已关闭。");
      }
      return action(...args);
    });
  };
  // The renderer never names a URL: it asks for the release the last check found.
  direct("app:check-update", async () => {
    const result = await fetchLatestRelease(app.getVersion(), (url, init) => net.fetch(url, init));
    releaseUrl = result.url;
    return result;
  });
  direct("app:open-release", async () => { await shell.openExternal(releaseUrl); });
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
  handle("app:set-language", async (next: unknown) => {
    if (!isLanguage(next)) throw new Error("Unsupported language.");
    if (next !== language) {
      await saveLanguage(preferencesFile, next);
      language = next;
      updateTrayMenu();
    }
    return snapshot();
  });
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
  handle("grants:set-direct-origin", async (origin: string, enabled: boolean) => {
    if (!webOrigins.has(origin) || typeof enabled !== "boolean") throw new Error("无效的网页来源。");
    const directOrigins = new Set(grants.directOrigins);
    if (enabled) directOrigins.add(origin);
    else directOrigins.delete(origin);
    sitePermissions.delete(origin);
    return update({ ...grants, directOrigins: [...directOrigins] });
  });
  handle("grants:set-rule-requests", async (enabled: boolean) => {
    if (typeof enabled !== "boolean") throw new Error("申请设置无效。");
    if (!enabled) pendingRequest?.abort();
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

function createWindowsTray(): void {
  const icon = app.isPackaged ? join(process.resourcesPath, "windows.ico") : join(app.getAppPath(), "ui", "windows.ico");
  tray = new Tray(icon);
  const open = () => { if (!quitting) foregroundWindow(); };
  tray.setToolTip("Mcp-File-CMD");
  updateTrayMenu();
  tray.on("click", open);
}

function updateTrayMenu(): void {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: text().trayOpen, click: () => { if (!quitting) foregroundWindow(); } },
    { type: "separator" },
    { label: text().trayQuit, click: () => app.quit() },
  ]));
}

function createWindow(): void {
  window = new BrowserWindow({
    title: text().windowTitle, width: 980, height: 690, minWidth: 620, minHeight: 490,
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
    if (app.isReady() && !quitting) foregroundWindow();
  });
  void app.whenReady().then(async () => {
    configFile = join(app.getPath("userData"), "local-grants.json");
    preferencesFile = join(app.getPath("userData"), "preferences.json");
    language = await readLanguage(preferencesFile, app.getLocale());
    void serialize(async () => {
      grants = await readGrants(configFile);
      // Temporary approvals from an earlier session must not survive a restart.
      const permanent = dropTemporary(grants);
      if (JSON.stringify(permanent) !== JSON.stringify(grants)) {
        await saveGrants(configFile, permanent);
        grants = permanent;
      }
      await startFilesystem();
    }).catch(error => console.error("加载文件授权失败", error));
    void serialize(listen);
    installHandlers();
    if (process.platform === "win32") {
      try { createWindowsTray(); }
      catch (error) {
        tray?.destroy();
        tray = undefined;
        console.error("创建系统托盘失败", error);
      }
    }
    createWindow();
    app.on("activate", () => { if (!quitting && !window) createWindow(); });
  });
  app.on("window-all-closed", () => {
    if (process.platform === "win32" && !tray && !quitting) app.quit();
  });
  app.on("before-quit", (event) => {
    event.preventDefault();
    if (quitting) return;
    quitting = true;
    shutdown.abort();
    runner.stop();
    pendingRequest?.abort();
    tray?.destroy();
    window?.destroy();
    // A stalled service must not leave an invisible process locking the installation.
    const deadline = setTimeout(() => app.exit(1), 10_000);
    void queue.then(() => Promise.allSettled([activeWeb?.stop(), filesystem.stop(),
      configFile ? retractEndpoint(configFile) : undefined])).then(results => {
      const failed = results.some(result => result.status === "rejected");
      clearTimeout(deadline);
      app.exit(failed ? 1 : 0);
    });
  });
}
