const { test } = require("node:test");
const assert = require("node:assert/strict");
const { startWebConnection, webUrl } = require("../dist/web-connection");

test("web discovery and file calls require an approved origin", async t => {
  const origin = "http://localhost:3080";
  const files = { status: { state: "paused" }, listTools: async () => [], callTool: async name => ({ content: [{ type: "text", text: name }] }) };
  let allowed = false;
  const approve = async site => allowed && site === origin;
  const connection = await startWebConnection("1", files, approve);
  t.after(() => connection.stop());
  const endpoint = webUrl.replace("localhost", "127.0.0.1");
  const headers = { origin,
    accept: "application/json, text/event-stream", "content-type": "application/json" };
  const post = (method, overrides = {}, suffix = "") => fetch(endpoint + suffix, {
    method: "POST", headers: { ...headers, ...overrides },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: method === "tools/call" ? { name: "list_allowed_directories", arguments: {} } : {} }),
  });
  const preflight = await fetch(endpoint, { method: "OPTIONS", headers: { origin } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  assert.equal((await post("tools/list", { origin: "http://localhost:3081" })).status, 403);
  assert.match(await (await post("tools/call")).text(), /未允许/);
  allowed = true;
  assert.match(await (await post("tools/call")).text(), /list_allowed_directories/);
  assert.equal((await post("tools/list", {}, "/wrong")).status, 404);
  assert.equal((await post("tools/list")).status, 200);
  await assert.rejects(startWebConnection("1", files, approve), /17329/);
  files.status = { state: "error", message: "test error" };
  assert.equal((await post("tools/list")).status, 503);
});
