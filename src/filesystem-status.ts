export type FilesystemStatus =
  | { state: "paused" }
  | { state: "ready"; nodeVersion: string; serverVersion: string }
  | { state: "error"; message: string };

export type ModuleName = "files" | "commands";
export type RuleList = "allow" | "deny";
export interface DirectoryGrant {
  path: string;
  read: boolean;
  write: boolean;
}

export type CommandRule =
  | { id: string; list: RuleList; pattern: string }
  | { id: string; list: "allow"; program: string; args: string[]; cwd: string };

export interface Grants {
  directories: DirectoryGrant[];
  commands: CommandRule[];
}

export interface Dashboard extends Grants {
  web?: { origin: string; url: string; lastRequest: string };
  filesystem: FilesystemStatus;
  connection: { command: string; args: string[]; env: { ELECTRON_RUN_AS_NODE: string } };
}

export interface DesktopAPI {
  load(): Promise<Dashboard>;
  addDirectories(): Promise<Dashboard>;
  setPermission(path: string, permission: "read" | "write", enabled: boolean): Promise<Dashboard>;
  addRule(list: RuleList, pattern: string): Promise<Dashboard>;
  remove(module: ModuleName, ids: string[]): Promise<Dashboard>;
  startWeb(site: string): Promise<Dashboard>;
  copyWebToken(): Promise<void>;
  stopWeb(): Promise<Dashboard>;
  retry(): Promise<Dashboard>;
}
