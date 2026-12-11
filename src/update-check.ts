/** Looks up the newest published release so the user can decide whether to update. */
export const repository = "kamike/Mcp-File-CMD";
export const releasesPage = `https://github.com/${repository}/releases`;
export const latestReleaseApi = `https://api.github.com/repos/${repository}/releases/latest`;

export interface UpdateCheck {
  /** The running version, always rendered as vX.Y.Z. */
  current: string;
  /** The newest published release, same shape. */
  latest: string;
  /** True only when the published release is strictly newer than the running one. */
  newer: boolean;
  /** Release notes as published on GitHub, plain text. */
  notes: string;
  /** The page the update button opens. */
  url: string;
}

export interface ReleaseResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type ReleaseFetch = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<ReleaseResponse>;

export function displayVersion(value: string): string {
  return "v" + value.trim().replace(/^v/i, "");
}

function parts(value: string): number[] {
  return value.trim().replace(/^v/i, "").split(".").map(part => Number.parseInt(part, 10) || 0);
}

/** Compare release numbers field by field; anything unparsable counts as 0. */
export function isNewer(latest: string, current: string): boolean {
  const left = parts(latest);
  const right = parts(current);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const a = left[i] ?? 0;
    const b = right[i] ?? 0;
    if (a !== b) return a > b;
  }
  return false;
}

/** The release body is shown in a dialog, so it is trimmed and kept as plain text. */
function releaseNotes(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 4000);
}

export async function fetchLatestRelease(current: string, request: ReleaseFetch): Promise<UpdateCheck> {
  let response: ReleaseResponse;
  try {
    response = await request(latestReleaseApi, {
      headers: { accept: "application/vnd.github+json", "user-agent": "Mcp-File-CMD" },
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new Error("无法连接 GitHub，请检查网络后重试。");
  }
  if (response.status === 404) throw new Error("GitHub 上还没有发布版本。");
  if (!response.ok) throw new Error("GitHub 返回 " + response.status + "，请稍后重试。");
  const release = await response.json().catch(() => undefined) as Record<string, unknown> | undefined;
  const tag = typeof release?.tag_name === "string" ? release.tag_name.trim() : "";
  if (!/^v?\d+(\.\d+)*$/.test(tag)) throw new Error("GitHub 未返回可识别的版本号。");
  // Only a release page of this repository may ever reach the browser.
  const page = release?.html_url;
  const url = typeof page === "string" && page.startsWith(releasesPage + "/") ? page : releasesPage;
  return {
    current: displayVersion(current),
    latest: displayVersion(tag),
    newer: isNewer(tag, current),
    notes: releaseNotes(release?.body),
    url,
  };
}
