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
  directOrigins?: string[];
  ruleRequests: boolean;
  directories: DirectoryGrant[];
  commands: CommandRule[];
}

export interface Dashboard extends Grants {
  webOrigins: string[];
  webError?: string;
  filesystem: FilesystemStatus;
  connection: { command: string; args: string[]; env: { ELECTRON_RUN_AS_NODE: string } };
}

export interface DesktopAPI {
  quit(): void;
  load(): Promise<Dashboard>;
  addDirectories(): Promise<Dashboard>;
  setPermission(path: string, permission: "read" | "write", enabled: boolean): Promise<Dashboard>;
  openDirectory(path: string): Promise<void>;
  setDirectOrigin(origin: string, enabled: boolean): Promise<Dashboard>;
  setRuleRequests(enabled: boolean): Promise<Dashboard>;
  onRulesChanged(callback: () => void): void;
  addRule(list: RuleList, pattern: string): Promise<Dashboard>;
  remove(module: ModuleName, ids: string[]): Promise<Dashboard>;
  retry(): Promise<Dashboard>;
}
