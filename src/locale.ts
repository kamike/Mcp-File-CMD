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
    permanentAllow: "永久加入白名单",
    chooseDirectory: "选择要授权的目录",
    chooseDirectories: "选择授权给文件 MCP 的目录",
    authorizeSelected: "授权所选目录",
    temporaryNote: (hours: number) => "默认只授权 " + hours + " 小时，退出桌面应用后失效。",
    chooseOther: "改选目录…",
    keepGrant: "始终保留此授权",
  },
  en: {
    windowTitle: "Local Toolbox",
    trayOpen: "Open Local Toolbox",
    trayQuit: "Quit Mcp-File-CMD",
    deny: "Deny",
    allow: "Allow",
    permanentAllow: "Add to allow list permanently",
    chooseDirectory: "Choose a folder to authorize",
    chooseDirectories: "Choose folders for File MCP",
    authorizeSelected: "Authorize selected",
    temporaryNote: (hours: number) => "Access lasts " + hours + " hours by default and ends when the desktop app quits.",
    chooseOther: "Choose another folder…",
    keepGrant: "Always keep this grant",
  },
} satisfies Record<Language, Record<string, unknown>>;
