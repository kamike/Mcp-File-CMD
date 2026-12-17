const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { fetchLatestRelease, isNewer, latestReleasePage } = require("../dist/update-check");

const tagPage = latestReleasePage.replace(/latest$/, "tag/");

/** Stands in for Electron's net: `answer` drives the request, `notes` answers the notes download. */
function fakeNet(answer, notes = async () => ({ ok: false })) {
  const calls = { requests: [], fetches: [] };
  return {
    calls,
    request(options) {
      calls.requests.push(options);
      const request = new EventEmitter();
      request.abort = () => {};
      request.end = () => setImmediate(answer, request);
      return request;
    },
    fetch(url) {
      calls.fetches.push(url);
      return notes(url);
    },
  };
}

// Electron reports an unfollowed redirect as an error right after the redirect event.
const redirectTo = target => request => {
  request.emit("redirect", 302, "HEAD", target, {});
  request.emit("error", new Error("Redirect was cancelled"));
};

test("release numbers are compared field by field", () => {
  assert.equal(isNewer("v0.5.0", "0.4.0"), true);
  assert.equal(isNewer("0.4.1", "v0.4.0"), true);
  assert.equal(isNewer("1.0.0", "0.9.9"), true);
  assert.equal(isNewer("v0.10.0", "v0.9.0"), true);
  assert.equal(isNewer("v0.4.0", "0.4.0"), false);
  assert.equal(isNewer("0.3.9", "0.4.0"), false);
  assert.equal(isNewer("0.4", "0.4.0"), false);
});

test("the newest release is read from the page redirect, never from the rate-limited API", async () => {
  const net = fakeNet(redirectTo(tagPage + "v0.5.0"),
    async () => ({ ok: true, text: async () => "## 更新日志\r\n\r\n- 新增检查更新\r\n" }));
  assert.deepEqual(await fetchLatestRelease("0.4.0", net), {
    current: "v0.4.0",
    latest: "v0.5.0",
    newer: true,
    notes: "## 更新日志\n\n- 新增检查更新",
  });
  assert.equal(net.calls.requests[0].url, latestReleasePage);
  assert.equal(net.calls.requests[0].redirect, "manual");
  assert.match(net.calls.fetches[0], /\/v0\.5\.0\/\.github\/release-notes\/v0\.5\.0\.md$/);
  for (const url of [net.calls.requests[0].url, ...net.calls.fetches]) assert.doesNotMatch(url, /api\.github\.com/);
});

test("an up-to-date app does not download release notes", async () => {
  const net = fakeNet(redirectTo(tagPage + "v0.5.0"));
  const update = await fetchLatestRelease("0.5.0", net);
  assert.equal(update.newer, false);
  assert.equal(net.calls.fetches.length, 0);
});

test("missing release notes never hide a new version", async () => {
  for (const notes of [async () => ({ ok: false }), async () => { throw new Error("offline"); }]) {
    const update = await fetchLatestRelease("0.4.0", fakeNet(redirectTo(tagPage + "v0.5.0"), notes));
    assert.equal(update.newer, true);
    assert.equal(update.notes, "");
  }
});

test("only a version tag of this repository is accepted", async () => {
  for (const target of ["https://example.com/releases/tag/v9.0.0", "https://github.com/other/repo/releases/tag/v9.0.0",
    latestReleasePage.replace(/\/latest$/, ""), tagPage + "nightly", tagPage + "v9.0.0/../../evil"]) {
    await assert.rejects(fetchLatestRelease("0.4.0", fakeNet(redirectTo(target))), /No published release/);
  }
});

test("HTTP and network failures are reported", async () => {
  await assert.rejects(fetchLatestRelease("0.4.0", fakeNet(request => request.emit("response", { statusCode: 429 }))), /429/);
  await assert.rejects(fetchLatestRelease("0.4.0", fakeNet(request => request.emit("error", new Error("net::ERR_FAILED")))), /ERR_FAILED/);
});
