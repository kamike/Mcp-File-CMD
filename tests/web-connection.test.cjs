const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Client } = require("@modelcontextprotocol/client");
const { StreamableHTTPClientTransport } = require("@modelcontextprotocol/client");
const { startWebConnection } = require("../dist/web-connection");
const { addCommandRule } = require("../dist/grants");

test("LibreChat discovers command policy and can request changes only when enabled and approved", async t => {
  const origin = "http://localhost:3080";
  const files = { status: { state: "paused" }, listTools: async () => [], callTool: async name => ({ content: [{ type: "text", text: name }] }) };
  const grants = { directories: [], commands: addCommandRule(addCommandRule([], "allow", "git *"), "deny", "git push *"), ruleRequests: false };
  let allowed = false, confirmed = false, prompts = 0, siteChecks = 0;
  const connection = await startWebConnection("1", files, async site => { siteChecks++; return allowed && site === origin; }, () => ({
    grants, request: async ({ list, pattern }) => {
      prompts++;
      if (!confirmed) return "拒绝";
      grants.commands = addCommandRule(grants.commands, list, pattern);
      return "已批准";
    },
  }), 0);
  t.after(() => connection.stop());
  const endpoint = new URL("http://127.0.0.1:" + connection.port + "/mcp");
  const client = new Client({ name: "librechat-test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(endpoint, { requestInit: { headers: { origin } } }));
  t.after(() => client.close());
  const names = async () => (await client.listTools()).tools.map(t => t.name);
  const call = (name, args = {}) => client.callTool({ name, arguments: args });
  const request = (reason, list = "allow") => call("request_command_rule", { list, pattern: "npm install *", reason });
  const policy = async () => JSON.parse((await call("list_command_rules")).content[0].text);
  assert.deepEqual(await names(), ["list_desktop_grants", "list_command_rules", "check_command_rule"]);
  assert.equal((await call("list_desktop_grants")).content[0].text, "SITE_ACCESS_REQUIRED");
  grants.directOrigins = ["http://localhost:3091"];
  assert.equal((await call("list_command_rules")).isError, true);
  assert.equal((await call("list_desktop_grants")).isError, true);
  grants.directOrigins = [origin];
  assert.deepEqual((await policy()).allow, ["git *"]);
  const inspect = async () => JSON.parse((await call("list_desktop_grants")).content[0].text);
  assert.deepEqual((await inspect()).directories, []);
  grants.directories = [{ path: "/in", read: true, write: false }, { path: "/out", read: false, write: true }, { path: "/off", read: false, write: false }];
  assert.deepEqual(await inspect(), { directories: grants.directories.slice(0, 2), allow: ["git *"], deny: ["git push *"], requestsEnabled: false });
  assert.equal(siteChecks, 0);
  assert.equal((await call("read_text_file")).isError, true);
  assert.equal(siteChecks, 1);
  allowed = true;
  assert.deepEqual(await policy(), { allow: ["git *"], deny: ["git push *"], requestsEnabled: false });
  const check = async (...args) => (await call("check_command_rule", { program: "git", args })).content[0].text;
  assert.equal(await check("status"), "allow");
  assert.equal(await check("push", "origin"), "deny");
  assert.equal((await request("安装本项目清单中声明的依赖")).isError, true);
  grants.ruleRequests = true;
  assert.ok((await names()).includes("request_command_rule"));
  assert.equal((await request("  ")).isError, true);
  assert.equal(prompts, 0);
  const reason = "安装项目清单中声明的依赖，以便运行其测试。";
  assert.match((await request(reason)).content[0].text, /拒绝/);
  assert.deepEqual((await policy()).allow, ["git *"]);
  confirmed = true;
  for (const list of ["allow", "deny"]) {
    assert.match((await request(reason, list)).content[0].text, /已批准/);
    assert.ok((await policy())[list].includes("npm install *"));
  }
  await request(reason);
  assert.equal(prompts, 3);
  grants.ruleRequests = false;
  assert.equal((await request(reason)).isError, true);
  const preflight = await fetch(endpoint, { method: "OPTIONS", headers: { origin } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  assert.equal((await fetch(endpoint, { headers: { origin: "http://localhost:3081" } })).status, 403);
  assert.equal((await fetch(endpoint + "/wrong", { headers: { origin } })).status, 404);
  await assert.rejects(startWebConnection("1", files, async () => false, () => ({ grants }), connection.port), /EADDRINUSE/);
  files.status = { state: "error", message: "test error" };
  assert.ok((await names()).includes("list_command_rules"));
});
