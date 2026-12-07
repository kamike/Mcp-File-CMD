import { contextBridge, ipcRenderer } from "electron";
import type { DesktopAPI } from "./filesystem-status";

const api: DesktopAPI = {
  load: () => ipcRenderer.invoke("grants:load"),
  addDirectories: () => ipcRenderer.invoke("grants:add-directories"),
  setPermission: (path, permission, enabled) => ipcRenderer.invoke("grants:set-permission", path, permission, enabled),
  addRule: (list, pattern) => ipcRenderer.invoke("grants:add-rule", list, pattern),
  remove: (module, ids) => ipcRenderer.invoke("grants:remove", module, ids),
  startWeb: site => ipcRenderer.invoke("web:start", site),
  copyWebToken: () => ipcRenderer.invoke("web:copy-token"),
  stopWeb: () => ipcRenderer.invoke("web:stop"),
  retry: () => ipcRenderer.invoke("filesystem:retry"),
};

contextBridge.exposeInMainWorld("desktop", api);
