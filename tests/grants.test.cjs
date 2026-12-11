const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtemp, mkdir, rm, writeFile, readFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { basename, join, resolve } = require("node:path");
const { addCommandRule, addDirectoryGrant, commandAllowed, dropTemporary, live, readGrants, saveGrants } = require("../dist/grants");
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
  // Requests default to on; only a saved false keeps them off, and each one is still
  // confirmed on the desktop.
  assert.equal(grants.ruleRequests, true);
  assert.equal((await readGrants(join(dir, "missing.json"))).ruleRequests, true);
  grants.commands = addCommandRule(grants.commands, "deny", "git push *");
  await saveGrants(file, grants);
  assert.deepEqual(await readGrants(file), grants);
  await saveGrants(file, { ...grants, ruleRequests: false });
  assert.equal((await readGrants(file)).ruleRequests, false);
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

test("temporary approvals expire on their own and never shorten a permanent grant", async t => {
  const dir = await mkdtemp(join(tmpdir(), "grant-expiry-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "config.json");
  const soon = Date.now() + 60_000;
  const past = Date.now() - 1;
  assert.equal(live({}), true);
  assert.equal(live({ expiresAt: soon }), true);
  assert.equal(live({ expiresAt: past }), false);
  await writeFile(file, JSON.stringify({
    ruleRequests: true,
    directories: [
      { path: dir, read: true, write: true, expiresAt: soon },
      { path: join(dir, "expired"), read: true, write: true, expiresAt: past },
    ],
    commands: [
      { id: "1", list: "allow", pattern: "git *", expiresAt: soon },
      { id: "2", list: "allow", pattern: "npm *", expiresAt: past },
    ],
  }));
  const grants = await readGrants(file);
  assert.deepEqual(grants.directories, [{ path: dir, read: true, write: true, expiresAt: soon }]);
  assert.deepEqual(grants.commands.map(rule => rule.pattern), ["git *"]);
  // Quitting the desktop app must not leave temporary approvals behind for the next session.
  assert.deepEqual(dropTemporary(grants), { ...grants, directories: [], commands: [] });
  await writeFile(file, JSON.stringify({ directories: [{ path: dir, read: true, write: true, expiresAt: "soon" }], commands: [] }));
  await assert.rejects(readGrants(file), /格式无效/);
  const temporary = addCommandRule([], "allow", "npm install *", soon);
  assert.equal(temporary[0].expiresAt, soon);
  assert.equal(addCommandRule(temporary, "allow", "npm install *", soon - 1)[0].expiresAt, soon);
  assert.equal(addCommandRule(temporary, "allow", "npm install *", soon + 1)[0].expiresAt, soon + 1);
  assert.equal(addCommandRule(temporary, "deny", "npm install *", soon).length, 2);
  const permanent = addCommandRule(temporary, "allow", "npm install *");
  assert.equal(permanent.length, 1);
  assert.equal(permanent[0].expiresAt, undefined);
  assert.equal(addCommandRule(permanent, "allow", "npm install *", soon)[0].expiresAt, undefined);
  const granted = addDirectoryGrant([], { path: dir, read: true, write: false, expiresAt: soon });
  assert.deepEqual(granted, [{ path: dir, read: true, write: false, expiresAt: soon }]);
  assert.deepEqual(addDirectoryGrant(granted, { path: dir, read: false, write: true, expiresAt: soon + 1 }),
    [{ path: dir, read: true, write: true, expiresAt: soon + 1 }]);
  assert.deepEqual(addDirectoryGrant(granted, { path: dir, read: false, write: true }),
    [{ path: dir, read: true, write: true }]);
  assert.equal(addDirectoryGrant(granted, { path: join(dir, "sub"), read: true, write: true }).length, 2);
  await saveGrants(file, grants);
  assert.deepEqual(await readGrants(file), grants);
});
