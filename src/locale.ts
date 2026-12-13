import { readFile, rename, writeFile } from "node:fs/promises";
import type { Language } from "./filesystem-status";

/** Systems set to any Chinese locale start in Chinese; everything else starts in English. */
export function systemLanguage(locale: string): Language {
  return /^zh\b/i.test(locale) ? "zh" : "en";
}

export function isLanguage(value: unknown): value is Language {
  return value === "zh" || value === "en";
}

// The choice lives apart from the grants, so a broken preference never touches permissions.
export async function readLanguage(file: string, locale: string): Promise<Language> {
  try {
    const value = JSON.parse(await readFile(file, "utf8"));
    if (isLanguage(value?.language)) return value.language;
  } catch {
    // Missing or unreadable preferences fall back to the system language.
  }
  return systemLanguage(locale);
}

export async function saveLanguage(file: string, language: Language): Promise<void> {
  const temp = file + ".tmp";
  await writeFile(temp, JSON.stringify({ language }, null, 2));
  await rename(temp, file);
}

/** Text the main process shows to the desktop user: tray, system dialogs and approvals. */
export const desktopText = {
  zh: {
    windowTitle: "本机工具台",
    trayOpen: "打开本机工具台",
    trayQuit: "退出 Mcp-File-CMD",
    deny: "拒绝",
    allow: "允许",
    siteTitle: "允许使用本机 MCP？",
    siteMessage: (origin: string) => origin + " 希望在聊天中访问本机 MCP 工具。",
    siteDetail: "允许后，该站点在本次桌面应用运行期间可以访问已授权的文件和命令规则。执行命令需要逐次确认。开启规则申请后，每条申请仍需单独确认。",
    chooseDirectory: "选择要授权的目录",
    chooseDirectories: "选择授权给文件 MCP 的目录",
    authorizeSelected: "授权所选目录",
    temporaryNote: (hours: number) => "默认只授权 " + hours + " 小时，退出桌面应用后失效。",
    chooseOther: "改选目录…",
    keepGrant: "始终保留此授权",
    runTitle: "本机命令执行",
    runMessage: (program: string) => "允许本次执行 " + program + "？",
    runOrigin: "请求来源：",
    runCwd: "工作目录：",
    runProgram: "程序路径：",
    runArgs: "参数：",
    runWarning: "程序将使用当前系统用户的权限运行。",
    runOnce: "运行一次",
  },
  en: {
    windowTitle: "Local Toolbox",
    trayOpen: "Open Local Toolbox",
    trayQuit: "Quit Mcp-File-CMD",
    deny: "Deny",
    allow: "Allow",
    siteTitle: "Allow local MCP access?",
    siteMessage: (origin: string) => origin + " wants to use local MCP tools in chat.",
    siteDetail: "If allowed, this site can use the authorized folders and command rules until the desktop app quits. Every command run is confirmed separately, and with rule requests enabled every request is confirmed separately too.",
    chooseDirectory: "Choose a folder to authorize",
    chooseDirectories: "Choose folders for File MCP",
    authorizeSelected: "Authorize selected",
    temporaryNote: (hours: number) => "Access lasts " + hours + " hours by default and ends when the desktop app quits.",
    chooseOther: "Choose another folder…",
    keepGrant: "Always keep this grant",
    runTitle: "Run local command",
    runMessage: (program: string) => "Run " + program + " this time?",
    runOrigin: "Requested by: ",
    runCwd: "Working directory: ",
    runProgram: "Program: ",
    runArgs: "Arguments: ",
    runWarning: "The program runs with the current OS user's permissions.",
    runOnce: "Run once",
  },
} satisfies Record<Language, Record<string, unknown>>;
