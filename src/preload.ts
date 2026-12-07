import { contextBridge, ipcRenderer } from "electron";
import type { FilesystemStatus } from "./filesystem-status";

contextBridge.exposeInMainWorld("filesystemDemo", {
  getStartupStatus: (): Promise<FilesystemStatus> => ipcRenderer.invoke("filesystem:startup-status"),
});
