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
  const asked = [];
  const connection = await startWebConnection("1", files, async site => { siteChecks++; return allowed && site === origin; }, () => ({
    grants, request: async request => {
      prompts++;
      asked.push(request);
      if (!confirmed) return { status: "denied", message: "用户已拒绝此申请。" };
      if (request.kind === "directory") {
        grants.directories = [...grants.directories, { path: request.path, read: request.read, write: request.write }];
      } else {
        grants.commands = addCommandRule(grants.commands, request.list, request.pattern);
      }
      return { status: "approved", message: "已批准：" + (request.kind === "directory" ? request.path : request.pattern) };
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
  const offered = await names();
  assert.ok(offered.includes("request_command_rule"));
  assert.ok(offered.includes("request_directory_access"));
  assert.equal((await request("  ")).isError, true);
  assert.equal((await call("request_command_rule", { list: "allow", pattern: "*", reason: "运行本任务需要的任意命令。" })).isError, true);
  assert.equal(prompts, 0);
  const reason = "安装项目清单中声明的依赖，以便运行其测试。";
  assert.match((await request(reason)).content[0].text, /拒绝/);
  assert.deepEqual((await policy()).allow, ["git *"]);
  confirmed = true;
  for (const list of ["allow", "deny"]) {
    assert.match((await request(reason, list)).content[0].text, /已批准/);
    assert.ok((await policy())[list].includes("npm install *"));
  }
  assert.match((await request(reason)).content[0].text, /权限已存在/);
  assert.equal(prompts, 3);
  // Directory requests reach the desktop through the same channel and the same validator.
  const dirReason = "需要读取项目目录中的配置文件以完成本次排查。";
  const directory = args => call("request_directory_access", { reason: dirReason, ...args });
  assert.equal((await directory({ path: "relative/dir", read: true, write: false })).isError, true);
  assert.equal((await directory({ path: "/in", read: true, write: false, reason: "太短" })).isError, true);
  assert.equal((await directory({ path: "/in", read: false, write: false })).isError, true);
  assert.match((await directory({ path: "/in/sub", read: true, write: false })).content[0].text, /权限已存在/);
  assert.equal(prompts, 3);
  assert.match((await directory({ path: "/out", read: true, write: true })).content[0].text, /已批准/);
  assert.equal(prompts, 4);
  assert.deepEqual(asked.at(-1), { kind: "directory", path: "/out", read: true, write: true, reason: dirReason });
  assert.ok((await inspect()).directories.some(dir => dir.path === "/out" && dir.read && dir.write));
  grants.ruleRequests = false;
  assert.equal((await request(reason)).isError, true);
  assert.equal((await directory({ path: "/in", read: true, write: true })).isError, true);
  assert.ok(!(await names()).includes("request_directory_access"));
  const preflight = await fetch(endpoint, { method: "OPTIONS", headers: { origin } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  assert.equal((await fetch(endpoint, { headers: { origin: "http://localhost:3081" } })).status, 403);
  assert.equal((await fetch(endpoint + "/wrong", { headers: { origin } })).status, 404);
  // Without an approval route this connection must not expose the approval path at all.
  assert.equal((await fetch(new URL("/approval", endpoint), { method: "POST" })).status, 404);
  await assert.rejects(startWebConnection("1", files, async () => false, () => ({ grants }), connection.port), /EADDRINUSE/);
  files.status = { state: "error", message: "test error" };
  assert.ok((await names()).includes("list_command_rules"));
});
