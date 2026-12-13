import { contextBridge, ipcRenderer } from "electron";
import type { DesktopAPI } from "./filesystem-status";

const api: DesktopAPI = {
  quit: () => ipcRenderer.send("app:quit"),
  load: () => ipcRenderer.invoke("grants:load"),
  addDirectories: () => ipcRenderer.invoke("grants:add-directories"),
  setPermission: (path, permission, enabled) => ipcRenderer.invoke("grants:set-permission", path, permission, enabled),
  openDirectory: path => ipcRenderer.invoke("grants:open-directory", path),
  setDirectOrigin: (origin, enabled) => ipcRenderer.invoke("grants:set-direct-origin", origin, enabled),
  setRuleRequests: enabled => ipcRenderer.invoke("grants:set-rule-requests", enabled),
  onRulesChanged: callback => { ipcRenderer.on("grants:rules-changed", () => callback()); },
  addRule: (list, pattern) => ipcRenderer.invoke("grants:add-rule", list, pattern),
  remove: (module, ids) => ipcRenderer.invoke("grants:remove", module, ids),
  retry: () => ipcRenderer.invoke("filesystem:retry"),
  checkUpdate: () => ipcRenderer.invoke("app:check-update"),
  openRelease: () => ipcRenderer.invoke("app:open-release"),
  setLanguage: language => ipcRenderer.invoke("app:set-language", language),
};

contextBridge.exposeInMainWorld("desktop", api);
