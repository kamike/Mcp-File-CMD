export type FilesystemStatus =
  | { state: "ready"; nodeVersion: string; serverVersion: string; sample: string }
  | { state: "error"; message: string };
