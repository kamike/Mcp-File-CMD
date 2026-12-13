export type FilesystemStatus =
  | { state: "paused" }
  | { state: "ready"; nodeVersion: string; serverVersion: string }
  | { state: "error"; message: string };

export type ModuleName = "files" | "commands";
/** Interface language of the desktop app; AI-facing tool messages are not translated. */
export type Language = "zh" | "en";
export type RuleList = "allow" | "deny";
export interface DirectoryGrant {
  path: string;
  read: boolean;
  write: boolean;
  /** Temporary grants disappear once this timestamp passes; permanent grants omit it. */
  expiresAt?: number;
}

export type CommandRule =
  | { id: string; list: RuleList; pattern: string; expiresAt?: number }
  | { id: string; list: "allow"; program: string; args: string[]; cwd: string; expiresAt?: number };

// A permission the AI side asks for. Only the desktop user can turn one into a grant.
export type AccessRequest =
  | { kind: "command"; list: RuleList; pattern: string; reason: string }
  | { kind: "directory"; path: string; read: boolean; write: boolean; reason: string };

export type RequestStatus = "approved" | "denied" | "pending";
export interface RequestOutcome { status: RequestStatus; message: string }
export interface RequestEnvelope { client: string; request: AccessRequest }

export interface Grants {
  directOrigins?: string[];
  ruleRequests: boolean;
  directories: DirectoryGrant[];
  commands: CommandRule[];
}

export interface Dashboard extends Grants {
  webOrigins: string[];
  webError?: string;
  /** The released version of this desktop app, shown at the bottom of the window. */
  appVersion: string;
  language: Language;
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
  checkUpdate(): Promise<import("./update-check").UpdateCheck>;
  openRelease(): Promise<void>;
  setLanguage(language: Language): Promise<Dashboard>;
}
