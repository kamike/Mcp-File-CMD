const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fetchLatestRelease, isNewer, latestReleaseApi, releasesPage } = require("../dist/update-check");

function responder(body, init = {}) {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: init.status === undefined || (init.status >= 200 && init.status < 300),
      status: init.status ?? 200,
      json: async () => {
        if (init.broken) throw new Error("bad json");
        return body;
      },
    };
  };
  return { calls, fetcher };
}

test("release numbers are compared field by field", () => {
  assert.equal(isNewer("v0.5.0", "0.4.0"), true);
  assert.equal(isNewer("0.4.1", "v0.4.0"), true);
  assert.equal(isNewer("1.0.0", "0.9.9"), true);
  assert.equal(isNewer("v0.10.0", "v0.9.0"), true);
  assert.equal(isNewer("v0.4.0", "0.4.0"), false);
  assert.equal(isNewer("0.3.9", "0.4.0"), false);
  assert.equal(isNewer("0.4", "0.4.0"), false);
});

test("the newest release is read from GitHub and reported against the running version", async () => {
  const { calls, fetcher } = responder({
    tag_name: "v0.5.0",
    html_url: releasesPage + "/tag/v0.5.0",
    body: "## 更新日志\r\n\r\n- 新增检查更新\r\n",
  });
  const update = await fetchLatestRelease("0.4.0", fetcher);
  assert.equal(calls[0].url, latestReleaseApi);
  assert.equal(calls[0].options.headers["user-agent"], "Mcp-File-CMD");
  assert.deepEqual(update, {
    current: "v0.4.0",
    latest: "v0.5.0",
    newer: true,
    notes: "## 更新日志\n\n- 新增检查更新",
    url: releasesPage + "/tag/v0.5.0",
  });
  const same = await fetchLatestRelease("0.5.0", responder({ tag_name: "v0.5.0" }).fetcher);
  assert.equal(same.newer, false);
  assert.equal(same.notes, "");
});

test("only a release page of this repository is ever opened", async () => {
  for (const html_url of ["https://example.com/evil", "https://github.com/other/repo/releases/tag/v9.0.0", 42]) {
    const update = await fetchLatestRelease("0.4.0", responder({ tag_name: "v0.9.0", html_url }).fetcher);
    assert.equal(update.url, releasesPage);
  }
});

test("unusable answers surface as readable messages instead of a version", async () => {
  await assert.rejects(fetchLatestRelease("0.4.0", responder({}, { status: 404 }).fetcher), /还没有发布版本/);
  await assert.rejects(fetchLatestRelease("0.4.0", responder({}, { status: 503 }).fetcher), /503/);
  await assert.rejects(fetchLatestRelease("0.4.0", responder({ tag_name: "latest" }).fetcher), /版本号/);
  await assert.rejects(fetchLatestRelease("0.4.0", responder({}, { broken: true }).fetcher), /版本号/);
  await assert.rejects(fetchLatestRelease("0.4.0", async () => { throw new Error("offline"); }), /无法连接 GitHub/);
});
