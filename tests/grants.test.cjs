const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtemp, mkdir, rm, writeFile, readFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { basename, join, resolve } = require("node:path");
const { addCommandRule, commandAllowed, readGrants, saveGrants } = require("../dist/grants");
const { Filesystem } = require("../dist/filesystem");

test("command lists match complete tokens and give deny rules precedence over new and legacy grants", () => {
  const program = resolve("bin", process.platform === "win32" ? "git.exe" : "git");
  const cwd = resolve("repo");
  let rules = addCommandRule([], "deny", "git push *");
  rules = addCommandRule(rules, "allow", "  git   * ");
  assert.equal(addCommandRule(rules, "allow", "git *").length, 2);
  assert.equal(commandAllowed(rules, "git", [], cwd), true);
  assert.equal(commandAllowed(rules, "git", ["status", "--short"], cwd), true);
  assert.equal(commandAllowed(rules, "git", ["push"], cwd), false);
  assert.equal(commandAllowed(rules, program, ["push", "origin"], cwd), false);
  assert.equal(commandAllowed(rules, "git-other", ["status"], cwd), false);
  const legacy = { list: "allow", id: "1", cwd, program, args: ["push"] };
  assert.equal(commandAllowed([legacy], program, ["push"], cwd), true);
  assert.equal(commandAllowed([legacy], program, ["push"], resolve("elsewhere")), false);
  assert.equal(commandAllowed([legacy, rules[0]], program, ["push"], cwd), false);
});

test("saved configuration migrates without broadening legacy grants", async t => {
  const dir = await mkdtemp(join(tmpdir(), "grant-migration-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "config.json");
  await writeFile(file, JSON.stringify({ directories: [dir], commands: [{
    id: "1", name: "查看当前用户", key: "whoami", program: join(dir, "whoami"), args: [], cwd: dir,
  }] }));
  const grants = await readGrants(file);
  assert.deepEqual(grants.directories, [{ path: dir, read: true, write: false }]);
  assert.equal(grants.commands[0].cwd, dir);
  assert.equal(grants.ruleRequests, false);
  grants.commands = addCommandRule(grants.commands, "deny", "git push *");
  await saveGrants(file, grants);
  assert.deepEqual(await readGrants(file), grants);
});

test("filesystem MCP enforces read-only, write-only, combined, and disabled grants", async t => {
  const dir = await mkdtemp(join(tmpdir(), "grant-mcp-"));
  const service = new Filesystem();
  t.after(async () => {
    await service.stop();
    await rm(dir, { recursive: true, force: true });
  });
  const grants = [];
  for (const [name, read, write] of [["ro", true, false], ["wo", false, true], ["rw", true, true], ["off", false, false]]) {
    const path = join(dir, name);
    await mkdir(path);
    await writeFile(join(path, "sample"), name);
    grants.push({ path, read, write });
  }
  await service.start(grants, "1.0.0");
  assert.equal(service.status.state, "ready", JSON.stringify(service.status));
  for (const grant of grants) {
    const path = join(grant.path, "sample");
    const reading = await service.callTool("read_text_file", { path });
    assert.equal(!reading.isError, grant.read);
    const writing = await service.callTool("write_file", { path, content: "new" });
    assert.equal(!writing.isError, grant.write);
    const edits = await service.callTool("edit_file", { path, edits: [{ oldText: "new", newText: "edit" }], dryRun: true });
    assert.equal(!edits.isError, grant.read && grant.write);
    assert.equal(await readFile(path, "utf8"), grant.write ? "new" : basename(grant.path));
  }
  await service.stop();
  await service.start(grants.map(g => ({ ...g, read: false, write: false })), "1.0.0");
  assert.equal(service.status.state, "paused");
});
