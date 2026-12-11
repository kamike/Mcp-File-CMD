const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtemp, rm, stat, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { approvalClient, approvalPath, approvalRoute, endpointFile, publishEndpoint, retractEndpoint } = require("../dist/approval");
const { startWebConnection } = require("../dist/web-connection");

const token = "a".repeat(64);
const reason = "需要读取项目目录中的配置文件以完成本次排查。";
const command = { kind: "command", list: "allow", pattern: "npm install *", reason };
const files = { status: { state: "paused" }, listTools: async () => [], callTool: async () => ({ content: [] }) };
const grants = { directories: [], commands: [], ruleRequests: true };

// One desktop-side approval endpoint: it records what it was asked and refuses directory requests.
async function desktop(t) {
  const asked = [];
  const route = approvalRoute(token, async envelope => {
    asked.push(envelope);
    if (envelope.request.kind === "directory") throw new Error("该目录包含应用自身的配置。");
    return { status: "approved", message: "已临时授权 2 小时：白名单 " + envelope.request.pattern };
  });
  const connection = await startWebConnection("1", files, async () => false, () => ({ grants }), 0, route);
  t.after(() => connection.stop());
  return { asked, connection, url: "http://127.0.0.1:" + connection.port + approvalPath };
}

test("the approval route answers only local processes holding the token", async t => {
  const { asked, url } = await desktop(t);
  const post = (body, headers = {}) => fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-approval-token": token, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const envelope = { client: "librechat 1", request: command };
  const refused = async (response, code) => {
    assert.equal(response.status, code);
    assert.equal(response.headers.get("access-control-allow-origin"), null);
    const outcome = await response.json();
    assert.equal(outcome.status, "denied");
    return outcome.message;
  };
  assert.match(await refused(await fetch(url), 405), /仅接受 POST/);
  // A page could only reach this route with an Origin header, and never without the token.
  assert.match(await refused(await post(envelope, { origin: "https://chat.ai2save.com" }), 403), /仅供本机/);
  assert.match(await refused(await post(envelope, { origin: "null" }), 403), /仅供本机/);
  assert.match(await refused(await post(envelope, { "x-approval-token": "b".repeat(64) }), 403), /令牌无效/);
  assert.match(await refused(await post(envelope, { "x-approval-token": "" }), 403), /令牌无效/);
  assert.match(await refused(await post({ client: "librechat 1", request: { ...command, reason: "太短" } }), 400), /至少 10/);
  assert.equal((await post("{not json")).status, 400);
  assert.match(await refused(await post({ client: "x", request: { ...command, reason: "很长的理由。".repeat(2000) } }), 413), /过长/);
  assert.deepEqual(asked, []);
  const approved = await post(envelope);
  assert.equal(approved.status, 200);
  assert.equal(approved.headers.get("access-control-allow-origin"), null);
  assert.equal(approved.headers.get("cache-control"), "no-store");
  assert.deepEqual(await approved.json(), { status: "approved", message: "已临时授权 2 小时：白名单 npm install *" });
  assert.deepEqual(asked, [{ client: "librechat 1", request: command }]);
  // Anything the model sends is normalized before it can reach the dialog.
  await post({ client: " claude\ncode ", request: { ...command, pattern: " npm   install  * " } });
  assert.deepEqual(asked.at(-1), { client: "claude code", request: command });
  await post({ request: command });
  assert.equal(asked.at(-1).client, "未知客户端");
  assert.match(await refused(await post({ client: "x", request: { path: process.cwd(), read: true, write: true, reason } }), 400),
    /应用自身的配置/);
});

test("a stdio server reaches the desktop through the published endpoint file", async t => {
  const { asked, connection, url } = await desktop(t);
  const dir = await mkdtemp(join(tmpdir(), "approval-endpoint-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const config = join(dir, "local-grants.json");
  const file = endpointFile(config);
  assert.equal(file, join(dir, "approval-endpoint.json"));
  const submit = approvalClient(config, () => "claude-code 1.2（stdio）");
  await assert.rejects(submit(command), /桌面应用未在运行/);
  await writeFile(file, "not json");
  await assert.rejects(submit(command), /桌面应用未在运行/);
  await writeFile(file, JSON.stringify({ port: 0, token }));
  await assert.rejects(submit(command), /桌面应用未在运行/);
  await writeFile(file, JSON.stringify({ port: connection.port }));
  await assert.rejects(submit(command), /桌面应用未在运行/);
  await publishEndpoint(config, connection.port, token);
  if (process.platform !== "win32") assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(await submit(command), { status: "approved", message: "已临时授权 2 小时：白名单 npm install *" });
  assert.deepEqual(asked.at(-1), { client: "claude-code 1.2（stdio）", request: command });
  // Errors raised by the desktop review reach the model as the message the user would see.
  await assert.rejects(submit({ kind: "directory", path: process.cwd(), read: true, write: true, reason }),
    /应用自身的配置/);
  await publishEndpoint(config, connection.port, "b".repeat(64));
  await assert.rejects(submit(command), /令牌无效/);
  await retractEndpoint(config);
  await assert.rejects(submit(command), /桌面应用未在运行/);
  assert.equal(url.endsWith(approvalPath), true);
});
