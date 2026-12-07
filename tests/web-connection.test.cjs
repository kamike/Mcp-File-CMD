const { test } = require("node:test");
const assert = require("node:assert/strict");
const { siteOrigin, startWebConnection, webUrl } = require("../dist/web-connection");

test("web discovery requires an approved origin and current token", async t => {
  const origin = "http://localhost:3080";
  assert.equal(siteOrigin(origin + "/"), origin);
  assert.throws(() => siteOrigin(origin + "/chat"));
  assert.throws(() => siteOrigin("https://me:secret@example.com"));
  const files = { status: { state: "paused" }, listTools: async () => [] };
  const connection = await startWebConnection(origin, "1", files);
  t.after(() => connection.stop());
  const endpoint = webUrl.replace("localhost", "127.0.0.1");
  const headers = { origin, authorization: "Bearer " + connection.info.token,
    accept: "application/json, text/event-stream", "content-type": "application/json" };
  const post = (method, overrides = {}, suffix = "") => fetch(endpoint + suffix, {
    method: "POST", headers: { ...headers, ...overrides },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: {} }),
  });
  const preflight = await fetch(endpoint, { method: "OPTIONS", headers: { origin } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  assert.equal((await post("tools/list", { origin: "http://localhost:3081" })).status, 403);
  assert.equal((await post("tools/list", { authorization: "" })).status, 401);
  assert.equal((await post("tools/list", {}, "/wrong")).status, 404);
  assert.equal((await post("tools/list")).status, 200);
  await assert.rejects(startWebConnection(origin, "1", files), /17329/);
  files.status = { state: "error", message: "test error" };
  assert.equal((await post("tools/list")).status, 503);
});
