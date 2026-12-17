import type { Net } from "electron";

/** Looks up the newest published release so the user can decide whether to update. */
export const repository = "kamike/Mcp-File-CMD";
/** GitHub redirects this page to the newest release: it answers the check and is the download link. */
export const latestReleasePage = `https://github.com/${repository}/releases/latest`;
const tagPage = `https://github.com/${repository}/releases/tag/`;

export interface UpdateCheck {
  /** The running version, always rendered as vX.Y.Z. */
  current: string;
  /** The newest published release, same shape. */
  latest: string;
  /** True only when the published release is strictly newer than the running one. */
  newer: boolean;
  /** Release notes as plain text, empty when they could not be loaded. */
  notes: string;
}

export type UpdateNet = Pick<Net, "request" | "fetch">;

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

/**
 * Read the newest tag from the redirect of the latest-release page. api.github.com allows only
 * 60 anonymous requests per hour and IP address, which users behind a shared proxy run out of
 * (403); the web page has no such quota. net.fetch hides redirect targets, hence net.request.
 */
function latestTag(net: UpdateNet): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = net.request({
      method: "HEAD", url: latestReleasePage, redirect: "manual", headers: { "user-agent": "Mcp-File-CMD" },
    });
    const timer = setTimeout(() => {
      reject(new Error("GitHub timed out"));
      request.abort();
    }, 10_000);
    request.on("redirect", (_status, _method, target) => {
      clearTimeout(timer);
      const tag = target.startsWith(tagPage) ? target.slice(tagPage.length) : "";
      if (/^v?\d+(\.\d+)*$/.test(tag)) resolve(tag);
      else reject(new Error("No published release found"));
    });
    request.on("response", response => {
      clearTimeout(timer);
      reject(new Error("GitHub HTTP " + response.statusCode));
      request.abort();
    });
    // A redirect that is not followed also ends here, after the promise has settled.
    request.on("error", error => {
      clearTimeout(timer);
      reject(error);
    });
    request.end();
  });
}

/** The release workflow publishes this file as the release notes. They are optional here. */
async function releaseNotes(tag: string, net: UpdateNet): Promise<string> {
  try {
    const response = await net.fetch(
      `https://raw.githubusercontent.com/${repository}/${tag}/.github/release-notes/${tag}.md`,
      { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) return "";
    return (await response.text()).replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 4000);
  } catch {
    return "";
  }
}

export async function fetchLatestRelease(current: string, net: UpdateNet): Promise<UpdateCheck> {
  const tag = await latestTag(net);
  const newer = isNewer(tag, current);
  return {
    current: displayVersion(current),
    latest: displayVersion(tag),
    newer,
    notes: newer ? await releaseNotes(tag, net) : "",
  };
}
