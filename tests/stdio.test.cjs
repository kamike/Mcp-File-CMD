const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtemp, realpath, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { Client } = require("@modelcontextprotocol/client");
const { StdioClientTransport } = require("@modelcontextprotocol/client/stdio");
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
  assert.deepEqual(await names(), ["list_desktop_grants", "list_command_rules", "check_command_rule"]);
  assert.equal((await write()).isError, true);
});
