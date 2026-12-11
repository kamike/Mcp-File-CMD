const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtemp, realpath, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { createServer } = require("node:http");
const { Client } = require("@modelcontextprotocol/client");
const { StdioClientTransport } = require("@modelcontextprotocol/client/stdio");
const { approvalPath, approvalRoute, publishEndpoint, retractEndpoint } = require("../dist/approval");
const { saveGrants } = require("../dist/grants");

test("external stdio client discovers authorized tools and observes changes on the same connection", async t => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), "external mcp ")));
  const config = join(dir, "grants.json");
  const sample = join(dir, "sample.txt");
  const client = new Client({ name: "integration-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await rm(dir, { recursive: true, force: true });
  });
  const grant = (read, write) => saveGrants(config, { directories: [{ path: dir, read, write }], commands: [] });
  await writeFile(sample, "hello");
  await grant(true, false);
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [resolve(__dirname, "../dist/stdio.js"), config],
    env: { ELECTRON_RUN_AS_NODE: "1" },
  }));
  const names = async () => (await client.listTools()).tools.map(tool => tool.name);
  const read = () => client.callTool({ name: "read_text_file", arguments: { path: sample } });
  const initial = await names();
  assert.ok(initial.includes("read_text_file"));
  assert.ok(!initial.includes("write_file"));
  assert.match((await read()).content[0].text, /hello/);
  await grant(false, true);
  assert.equal((await read()).isError, true);
  assert.ok((await names()).includes("write_file"));
  await writeFile(config, "invalid");
  const write = () => client.callTool({ name: "write_file", arguments: { path: sample, content: "updated" } });
  assert.equal((await write()).isError, true);
  await grant(false, false);
  // A configuration that never mentions requests leaves them on, so the request tools stay listed.
  assert.deepEqual(await names(), ["list_desktop_grants", "list_command_rules", "check_command_rule",
    "request_command_rule", "request_directory_access"]);
  assert.equal((await write()).isError, true);
});

test("external stdio client asks the running desktop app for missing permissions", async t => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), "external approval ")));
  const config = join(dir, "grants.json");
  const token = "c".repeat(64);
  const asked = [];
  const route = approvalRoute(token, async envelope => {
    asked.push(envelope);
    return { status: "approved", message: "已临时授权 2 小时：白名单 " + envelope.request.pattern };
  });
  const desktop = createServer((req, res) => {
    if (req.url === approvalPath) void route(req, res).catch(() => res.end());
    else res.writeHead(404).end();
  });
  await new Promise(done => desktop.listen(0, "127.0.0.1", done));
  const client = new Client({ name: "integration-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await retractEndpoint(config);
    await new Promise(done => desktop.close(done));
    await rm(dir, { recursive: true, force: true });
  });
  await saveGrants(config, { directories: [{ path: dir, read: true, write: true }], commands: [], ruleRequests: true });
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [resolve(__dirname, "../dist/stdio.js"), config],
    env: { ELECTRON_RUN_AS_NODE: "1" },
  }));
  const names = (await client.listTools()).tools.map(tool => tool.name);
  assert.ok(names.includes("request_command_rule"));
  assert.ok(names.includes("request_directory_access"));
  const reason = "需要安装项目清单中声明的依赖以运行其测试。";
  const request = (args = {}) => client.callTool({
    name: "request_command_rule", arguments: { list: "allow", pattern: "npm install *", reason, ...args },
  });
  assert.equal((await request({ reason: "太短" })).isError, true);
  // Without the desktop app there is nobody to ask, and the model must be told exactly that.
  const unavailable = await request();
  assert.equal(unavailable.isError, true);
  assert.match(unavailable.content[0].text, /桌面应用未在运行/);
  await publishEndpoint(config, desktop.address().port, token);
  assert.match((await request()).content[0].text, /已临时授权 2 小时：白名单 npm install \*/);
  assert.equal(asked.length, 1);
  assert.equal(asked[0].client, "integration-test 1.0.0（stdio）");
  assert.deepEqual(asked[0].request, { kind: "command", list: "allow", pattern: "npm install *", reason });
  const directory = await client.callTool({
    name: "request_directory_access", arguments: { path: dir, read: true, write: false, reason },
  });
  // The grants file already covers this directory, so no prompt is needed at all.
  assert.match(directory.content[0].text, /权限已存在/);
  assert.equal(asked.length, 1);
});
