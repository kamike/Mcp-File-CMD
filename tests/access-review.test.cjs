const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtemp, mkdir, realpath, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join, parse, sep } = require("node:path");
const { AccessReview, breadth, covers, describe: prompt, label, parseRequest, permissionText,
  printable, requestLimit, satisfied, summary, temporaryGrant } = require("../dist/access-review");
const { addCommandRule } = require("../dist/grants");

const reason = "需要安装项目清单中声明的依赖以运行其测试。";
const commandRequest = { kind: "command", list: "allow", pattern: "npm install *", reason };

test("one validator guards every request before the desktop ever shows it", () => {
  assert.deepEqual(parseRequest({ kind: "command", list: "allow", pattern: "  npm   install  * ", reason: " " + reason + "\n" }),
    commandRequest);
  // Without an explicit kind a path means a directory request and anything else a command.
  assert.deepEqual(parseRequest({ path: process.cwd(), read: true, write: false, reason }),
    { kind: "directory", path: process.cwd(), read: true, write: false, reason });
  const rejects = (value, message) => assert.throws(() => parseRequest(value), message);
  rejects(undefined, /申请内容无效/);
  rejects("request", /申请内容无效/);
  rejects({ kind: "network", reason }, /未知的申请类型/);
  rejects({ ...commandRequest, reason: "太短" }, /至少 10/);
  rejects({ ...commandRequest, reason: undefined }, /至少 10/);
  rejects({ ...commandRequest, reason: reason + "\u0007" }, /不可显示/);
  rejects({ ...commandRequest, list: "maybe" }, /白名单/);
  rejects({ ...commandRequest, pattern: "npm\ninstall" }, /单行命令模式/);
  rejects({ ...commandRequest, pattern: "x".repeat(257) }, /单行命令模式/);
  rejects({ ...commandRequest, pattern: "*" }, /具体程序/);
  rejects({ ...commandRequest, reason: commandRequest.pattern }, /重复命令模式/);
  rejects({ kind: "directory", path: join("relative", "dir"), read: true, write: true, reason }, /绝对路径/);
  rejects({ kind: "directory", path: process.cwd(), read: "yes", write: false, reason }, /true\/false/);
  rejects({ kind: "directory", path: process.cwd(), read: false, write: false, reason }, /至少申请读取或写入/);
  rejects({ kind: "directory", path: process.cwd(), read: true, write: false, reason: process.cwd() }, /重复目录路径/);
  assert.equal(printable("ok", 2), true);
  assert.equal(printable("abc", 2), false);
  assert.equal(printable("a\u0000b", 8), false);
  assert.equal(printable(7, 8), false);
});

test("text from the model cannot forge extra lines in the desktop dialog", () => {
  assert.equal(label(" claude-code\n1.2 "), "claude-code 1.2");
  assert.equal(label("a\u0000\u202eb"), "ab");
  assert.equal(label(""), "未知客户端");
  assert.equal(label(42), "未知客户端");
  assert.equal(label("x".repeat(200)).length, 80);
  const command = prompt("librechat", commandRequest);
  assert.equal(command.chooseDirectory, false);
  assert.match(command.detail.join(""), /永久保存.*直接执行/);
  assert.match(command.message, /npm install \*/);
  assert.equal(command.detail[0], "申请来源：librechat");
  assert.ok(command.detail.some(line => line.includes(reason) && line.includes("不可信")));
  assert.ok(!command.detail.some(line => line.startsWith("⚠")));
  const broad = prompt("librechat", { kind: "command", list: "allow", pattern: "git *", reason });
  assert.ok(broad.detail.some(line => line.includes("任意参数组合")));
  const directory = prompt("cursor", { kind: "directory", path: process.cwd(), read: true, write: true, reason });
  assert.equal(directory.chooseDirectory, true);
  assert.match(directory.message, /读取和写入/);
  assert.ok(directory.detail.some(line => line.includes("全部子目录")));
});

test("desktop dialogs follow the interface language", () => {
  const command = prompt("librechat", commandRequest, "en");
  assert.equal(command.title, "Command rule request");
  assert.equal(command.detail[0], "Requested by: librechat");
  assert.ok(command.detail.some(line => line.includes(reason) && line.includes("not verified")));
  assert.match(command.detail.join(""), /saved permanently.*run matching commands directly/);
  const broad = prompt("librechat", { kind: "command", list: "allow", pattern: "git *", reason }, "en");
  assert.ok(broad.detail.some(line => line.includes("any arguments")));
  const directory = prompt("cursor", { kind: "directory", path: process.cwd(), read: true, write: true, reason }, "en");
  assert.match(directory.message, /read and write/);
  assert.equal(directory.chooseDirectory, true);
  // Without a language the dialogs stay in Chinese.
  assert.equal(prompt("cursor", commandRequest).title, "命令规则申请");
});

test("breadth warns about wildcards and covers follows directory containment", () => {
  assert.match(breadth("bash *"), /执行任意代码/);
  assert.match(breadth(join(parse(process.cwd()).root, "tools", "python3") + " *"), /执行任意代码/);
  assert.match(breadth("git *"), /任意参数组合/);
  assert.equal(breadth("git status"), undefined);
  assert.equal(breadth("npm install *"), undefined);
  const root = join(parse(process.cwd()).root, "work");
  assert.equal(covers(root, root), true);
  assert.equal(covers(root, join(root, "deep", "nested")), true);
  assert.equal(covers(root, join(root, "..", "other")), false);
  assert.equal(covers(join(root, "deep"), root), false);
});

test("existing grants answer a request without prompting the user", () => {
  const root = join(parse(process.cwd()).root, "work");
  const grants = {
    ruleRequests: true,
    directories: [{ path: root, read: true, write: false }],
    commands: addCommandRule([], "allow", "git *"),
  };
  assert.equal(satisfied(grants, { kind: "command", list: "allow", pattern: "git *", reason }), true);
  assert.equal(satisfied(grants, { kind: "command", list: "deny", pattern: "git *", reason }), false);
  // A wildcard already covers narrower requests.
  assert.equal(satisfied(grants, { kind: "command", list: "allow", pattern: "git status", reason }), true);
  const directory = (path, read, write) => satisfied(grants, { kind: "directory", path, read, write, reason });
  assert.equal(directory(join(root, "sub"), true, false), true);
  assert.equal(directory(root, true, true), false);
  assert.equal(directory(join(root, "..", "other"), true, false), false);
  assert.equal(permissionText({ kind: "directory", path: root, read: true, write: true, reason }), "读取和写入");
  assert.equal(permissionText({ kind: "directory", path: root, read: false, write: true, reason }), "写入");
  assert.match(summary(commandRequest), /^白名单 npm install \*$/);
  assert.match(summary({ kind: "directory", path: root, read: true, write: false, reason }), /（读取）$/);
});

test("a directory request is vetted before the user is asked to approve it", async t => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), "access-review-")));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const work = join(dir, "work");
  const appData = join(dir, "config", "local-grants");
  await mkdir(work);
  await mkdir(appData, { recursive: true });
  const file = join(dir, "file.txt");
  await writeFile(file, "data");
  const review = new AccessReview(() => [appData]);
  assert.equal(await review.vetDirectory(work + sep + "." + sep), work);
  await assert.rejects(review.vetDirectory(join("relative", "dir")), /绝对路径/);
  await assert.rejects(review.vetDirectory(join(dir, "missing")), /目录不存在/);
  await assert.rejects(review.vetDirectory(file), /不是目录/);
  await assert.rejects(review.vetDirectory(parse(dir).root), /磁盘根目录/);
  // Granting a parent of the app's own configuration would let one approval widen the next.
  await assert.rejects(review.vetDirectory(dir), /应用自身的配置/);
});

test("the review settles repeats itself and leaves only fresh requests to the user", async t => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), "access-decide-")));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const review = new AccessReview(() => []);
  const grants = { ruleRequests: true, directories: [], commands: addCommandRule([], "allow", "git *") };
  const ask = (client, request) => review.prepare(client, request, grants);
  const known = await ask("a", { kind: "command", list: "allow", pattern: "git *", reason });
  assert.equal(known.kind, "settled");
  assert.equal(known.outcome.status, "approved");
  assert.match(known.outcome.message, /权限已存在/);
  const fresh = await ask("a", commandRequest);
  assert.deepEqual(fresh, { kind: "ask", request: commandRequest });
  // The vetted real path, not the text the model sent, is what the user approves.
  const asked = await ask("a", { kind: "directory", path: dir + sep + "." + sep, read: true, write: true, reason });
  assert.equal(asked.kind, "ask");
  assert.equal(asked.request.path, dir);
  const denial = { status: "denied", message: "用户已拒绝此申请。" };
  review.record("a", denial, commandRequest);
  assert.deepEqual(await ask("a", commandRequest), { kind: "settled", outcome: denial });
  assert.equal((await ask("b", commandRequest)).kind, "ask");
  for (let i = 0; i < requestLimit - 1; i++) {
    assert.equal((await ask("b", { kind: "command", list: "allow", pattern: "p" + i + " *", reason })).kind, "ask");
  }
  const flooded = await ask("b", { kind: "command", list: "allow", pattern: "last *", reason });
  assert.equal(flooded.kind, "settled");
  assert.match(flooded.outcome.message, /申请次数过多/);
  // Another client is unaffected by the flood, and already-granted scopes still answer directly.
  assert.equal((await ask("a", { kind: "command", list: "deny", pattern: "git push *", reason })).kind, "ask");
});

test("approvals expire unless the user keeps them, and are only ever widened", () => {
  const review = new AccessReview(() => []);
  const dir = join(parse(process.cwd()).root, "work");
  const empty = { ruleRequests: true, directories: [], commands: [] };
  const before = Date.now();
  const temporary = review.apply(empty, commandRequest, false);
  const [rule] = temporary.commands;
  assert.equal(rule.pattern, "npm install *");
  assert.ok(rule.expiresAt > before && rule.expiresAt <= Date.now() + temporaryGrant);
  const permanent = review.apply(temporary, commandRequest, true);
  assert.equal(permanent.commands.length, 1);
  assert.equal(permanent.commands[0].expiresAt, undefined);
  assert.equal(review.apply(permanent, commandRequest, false).commands[0].expiresAt, undefined);
  const read = review.apply(empty, { kind: "directory", path: dir, read: true, write: false, reason }, false);
  assert.ok(read.directories[0].expiresAt > before);
  assert.deepEqual(read.directories[0].read, true);
  assert.deepEqual(read.directories[0].write, false);
  const write = review.apply(read, { kind: "directory", path: dir, read: false, write: true, reason }, true);
  assert.equal(write.directories.length, 1);
  assert.deepEqual(write.directories[0], { path: dir, read: true, write: true });
});
