import { contextBridge, ipcRenderer } from "electron";
import type { DesktopAPI } from "./filesystem-status";

const api: DesktopAPI = {
  load: () => ipcRenderer.invoke("grants:load"),
  addDirectories: () => ipcRenderer.invoke("grants:add-directories"),
  chooseCommands: () => ipcRenderer.invoke("grants:choose-commands"),
  grantCommands: (keys) => ipcRenderer.invoke("grants:add-commands", keys),
  remove: (module, ids) => ipcRenderer.invoke("grants:remove", module, ids),
  retry: () => ipcRenderer.invoke("filesystem:retry"),
};

contextBridge.exposeInMainWorld("desktop", api);
