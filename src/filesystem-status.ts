export type FilesystemStatus =
  | { state: "paused" }
  | { state: "ready"; nodeVersion: string; serverVersion: string }
  | { state: "error"; message: string };

export type ModuleName = "files" | "commands";
export interface CommandPreset {
  key: string;
  name: string;
  program: string;
  args: string[];
}

export interface CommandRule extends CommandPreset {
  id: string;
  cwd: string;
}

export interface Grants {
  directories: string[];
  commands: CommandRule[];
}

export interface Dashboard extends Grants {
  filesystem: FilesystemStatus;
}

export interface CommandChoices {
  cwd: string;
  presets: CommandPreset[];
}

export interface DesktopAPI {
  load(): Promise<Dashboard>;
  addDirectories(): Promise<Dashboard>;
  chooseCommands(): Promise<CommandChoices | null>;
  grantCommands(keys: string[]): Promise<Dashboard>;
  remove(module: ModuleName, ids: string[]): Promise<Dashboard>;
  retry(): Promise<Dashboard>;
}
