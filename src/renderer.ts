type DashboardState = import("./filesystem-status").Dashboard;
type PanelName = import("./filesystem-status").ModuleName;
type ListName = import("./filesystem-status").RuleList;
type DirectoryItem = import("./filesystem-status").DirectoryGrant;
type CommandItem = import("./filesystem-status").CommandRule;
type UiLanguage = import("./filesystem-status").Language;
type UpdateInfo = import("./update-check").UpdateCheck;
interface Window { desktop: import("./filesystem-status").DesktopAPI }

// Interface text. Static markup carries data-i18n keys; dynamic text goes through t().
const zhText = {
  "app.name": "本机工具台",
  "app.quit": "退出软件",
  "nav.label": "MCP 模块",
  "module.files": "文件 MCP",
  "module.commands": "命令MCP",
  "language.title": "切换界面语言",
  "language.switch": "English",
  "files.description": "添加本地目录授予读写权限后，AI 可以通过 MCP 操作授权的目录。标为「临时」的授权到期或退出软件后失效。",
  "files.add": "授权目录",
  "files.listTitle": "已授权目录",
  "files.empty": "尚未授权目录",
  "files.emptyHint": "点击「授权目录」，可一次选择多个文件夹。",
  "files.open": "在系统文件管理器中打开 {path}",
  "files.read": "读",
  "files.write": "写",
  "commands.introAllow": "添加白名单命令后，AI 才可以通过 MCP 调用你授权的命令。",
  "commands.introDeny": "如果禁止某一类命令，就添加黑名单。",
  "commands.introWildcardBefore": "添加命令中的 ",
  "commands.introWildcardAfter": " 表示匹配任意字符。",
  "commands.introPriority": "黑名单优先匹配。",
  "commands.lists": "命令名单",
  "commands.requests": "允许 AI 客户端申请命令规则或目录权限",
  "commands.addRule": "添加规则",
  "commands.cwd": "工作目录 · {cwd}",
  "commands.emptyAllow": "白名单暂无规则",
  "commands.emptyDeny": "黑名单暂无规则",
  "list.allow": "白名单",
  "list.deny": "黑名单",
  "panel.label": "授权列表",
  "panel.entries": "授权项目",
  "common.retry": "重试",
  "common.selectAll": "全选",
  "common.removeSelected": "移除所选",
  "common.selected": "已选 {n} 项",
  "common.select": "选择 {name}",
  "common.close": "关闭",
  "common.cancel": "取消",
  "common.copied": "已复制",
  "common.working": "正在处理…",
  "temporary.tag": "临时 · 剩 {left}",
  "temporary.minutes": "{n} 分钟",
  "temporary.hours": "{n} 小时",
  "status.loading": "等待读取配置",
  "status.loadingGrants": "等待读取授权配置",
  "status.ready": "文件服务运行中",
  "status.paused": "文件服务已暂停",
  "status.error": "文件服务异常",
  "version.loading": "版本读取中",
  "version.check": "点击检查更新",
  "guide.open": "连接指南",
  "guide.format": "连接方式",
  "guide.web": "LibreChat 网页（本机 HTTP）",
  "guide.other": "其他本机 stdio 客户端",
  "guide.directLegend": "允许以下站点直接使用已授权的目录和白名单命令",
  "guide.directNote": "勾选后，该站点可按当前目录权限读写文件，并以当前系统用户身份执行匹配的命令。新增命令规则仍需确认。",
  "guide.copyUrl": "复制链接",
  "guide.copyUrlFailed": "请选中地址并手动复制。",
  "guide.step1": "1. 授权文件夹",
  "guide.step1Text": "在「文件 MCP → 授权目录」选择文件夹，勾选读或写权限。",
  "guide.step2": "2. 配置本机 stdio 客户端",
  "guide.step2Text": "客户端通过命令启动服务，配置完成后可以关闭桌面应用。",
  "guide.mergeBefore": "已有其他服务时，只合并 ",
  "guide.mergeAfter": " 条目。路径已按本机生成，移动项目后请重新复制。",
  "guide.configLabel": "客户端配置",
  "guide.copyConfig": "复制配置",
  "guide.copyConfigFailed": "请选中上方配置并手动复制。",
  "guide.noConfig": "请先在工具台成功加载本机配置。",
  "guide.step3": "3. 验证连接",
  "guide.step3Text": "保存配置后，重启客户端或重新启动该 MCP 服务。授权了「读」权限后，试着让助手“用 mcp-file-cmd 列出允许访问的目录”，核对返回的目录，再让它列出其中的文件。",
  "guide.troubleTitle": "连接失败或工具列表为空？",
  "guide.troubleStart": "启动失败时，核对 command、args 和 env 是否完整，并确认客户端与工具台在同一台电脑上运行。LibreChat 网页请选择上方的「LibreChat 网页（本机 HTTP）」。",
  "guide.troubleEmpty": "列表为空或操作被拒绝时，检查对应目录的读写权限。权限修改会在下一次调用时读取，客户端若缓存了工具列表，请重新连接。",
  "guide.cmdNote": " 可查询当前名单和检查命令是否匹配。在「命令MCP」开启申请后，网页和 stdio 客户端都可申请命令规则或目录权限，由用户在桌面逐条审批；stdio 客户端申请时需保持桌面应用运行。",
  "guide.claude": "在 Claude Desktop 的设置中打开「开发者 → 编辑配置」，将配置合并到 claude_desktop_config.json。",
  "guide.cursor": "在 Cursor 的 MCP 设置中添加自定义服务。项目配置可写入项目下的 .cursor/mcp.json。",
  "guide.vscode": "在项目中打开或创建 .vscode/mcp.json，将服务加入 servers，再从 MCP 服务列表启动。",
  "guide.otherHint": "在客户端选择本地命令（stdio）。按下方条目填写 command，将 args 逐项添加，并按 env 设置环境变量。",
  "rule.title": "添加命令规则",
  "rule.addTo": "添加到",
  "rule.pattern": "命令模式",
  "rule.help": "末尾的 * 匹配任意数量的参数。例如 git * 匹配 Git 的所有子命令。黑名单优先。",
  "update.title": "发现新版本",
  "update.notes": "更新日志",
  "update.hint": "将在浏览器打开 GitHub 发布页，下载对应系统的安装包并运行即可。",
  "update.later": "稍后再说",
  "update.now": "前往 GitHub 下载",
  "update.view": "在 GitHub 查看最新版本",
  "update.noNotes": "更新说明请在 GitHub 发布页查看。",
  "update.summary": "当前版本 {current}，最新版本 {latest}。",
  "update.checking": "正在检查更新…",
  "update.found": "发现新版本 {latest}",
  "update.latest": "已是最新版本 {current}",
  "update.failed": "暂时无法检查更新",
  "update.openFailed": "打开下载页面失败：{error}",
};
type TextKey = keyof typeof zhText;

const enText: Record<TextKey, string> = {
  "app.name": "Local Toolbox",
  "app.quit": "Quit app",
  "nav.label": "MCP modules",
  "module.files": "File MCP",
  "module.commands": "Command MCP",
  "language.title": "Switch interface language",
  "language.switch": "中文",
  "files.description": "Grant read or write access to local folders so AI can use them through MCP. “Temporary” grants end when they expire or you quit the app.",
  "files.add": "Add folder",
  "files.listTitle": "Authorized folders",
  "files.empty": "No folders authorized yet",
  "files.emptyHint": "Click “Add folder” to pick one or more folders.",
  "files.open": "Open {path} in the file manager",
  "files.read": "Read",
  "files.write": "Write",
  "commands.introAllow": "AI can only run commands through MCP after you add them to the allow list.",
  "commands.introDeny": "To block a kind of command, add it to the deny list.",
  "commands.introWildcardBefore": "A ",
  "commands.introWildcardAfter": " in a rule matches anything.",
  "commands.introPriority": "Deny rules take precedence.",
  "commands.lists": "Command lists",
  "commands.requests": "Let AI clients request command rules or folder access",
  "commands.addRule": "Add rule",
  "commands.cwd": "Working directory · {cwd}",
  "commands.emptyAllow": "The allow list is empty",
  "commands.emptyDeny": "The deny list is empty",
  "list.allow": "Allow list",
  "list.deny": "Deny list",
  "panel.label": "Grants",
  "panel.entries": "Granted items",
  "common.retry": "Retry",
  "common.selectAll": "Select all",
  "common.removeSelected": "Remove selected",
  "common.selected": "{n} selected",
  "common.select": "Select {name}",
  "common.close": "Close",
  "common.cancel": "Cancel",
  "common.copied": "Copied",
  "common.working": "Working…",
  "temporary.tag": "Temporary · {left} left",
  "temporary.minutes": "{n} min",
  "temporary.hours": "{n} h",
  "status.loading": "Loading settings",
  "status.loadingGrants": "Loading grant settings",
  "status.ready": "File service running",
  "status.paused": "File service paused",
  "status.error": "File service error",
  "version.loading": "Loading version",
  "version.check": "Click to check for updates",
  "guide.open": "Connection guide",
  "guide.format": "Connection type",
  "guide.web": "LibreChat web (local HTTP)",
  "guide.other": "Other local stdio client",
  "guide.directLegend": "Let these sites use authorized folders and allowed commands directly",
  "guide.directNote": "Checked sites can read and write files within your folder permissions and run allowed commands as the current OS user. New command rules still need your approval.",
  "guide.copyUrl": "Copy link",
  "guide.copyUrlFailed": "Select the address and copy it manually.",
  "guide.step1": "1. Authorize folders",
  "guide.step1Text": "Choose folders under “File MCP → Add folder” and tick read or write access.",
  "guide.step2": "2. Configure a local stdio client",
  "guide.step2Text": "The client starts the service itself, so you can close the desktop app once configured.",
  "guide.mergeBefore": "If you already have other servers, merge only the ",
  "guide.mergeAfter": " entry. Paths are specific to this computer; copy again after moving the project.",
  "guide.configLabel": "Client configuration",
  "guide.copyConfig": "Copy configuration",
  "guide.copyConfigFailed": "Select the configuration above and copy it manually.",
  "guide.noConfig": "Load the local settings in the toolbox first.",
  "guide.step3": "3. Verify the connection",
  "guide.step3Text": "Save, then restart the client or the MCP service. With read access granted, ask the assistant to “use mcp-file-cmd to list the allowed directories”, check the result, then have it list the files inside.",
  "guide.troubleTitle": "Connection failed or no tools listed?",
  "guide.troubleStart": "If it fails to start, check that command, args and env are complete and that the client runs on this computer. For LibreChat web, choose “LibreChat web (local HTTP)” above.",
  "guide.troubleEmpty": "If no tools appear or an action is refused, check the folder's read and write access. Changes apply on the next call; reconnect if the client caches its tool list.",
  "guide.cmdNote": " shows the current lists and checks whether a command matches. With requests enabled there, web and stdio clients can ask for command rules or folder access, and you approve each one on the desktop. Keep the desktop app running for stdio requests.",
  "guide.claude": "In Claude Desktop settings, open “Developer → Edit Config” and merge the configuration into claude_desktop_config.json.",
  "guide.cursor": "Add a custom server in Cursor's MCP settings. A project configuration can go in .cursor/mcp.json inside the project.",
  "guide.vscode": "Open or create .vscode/mcp.json in the project, add the server under servers, then start it from the MCP server list.",
  "guide.otherHint": "Choose a local command (stdio) server in the client. Fill in command from the entry below, add each item of args, and set the variables from env.",
  "rule.title": "Add command rule",
  "rule.addTo": "Add to",
  "rule.pattern": "Command pattern",
  "rule.help": "A trailing * matches any number of arguments. For example, git * matches every Git subcommand. Deny rules take precedence.",
  "update.title": "New version available",
  "update.notes": "Release notes",
  "update.hint": "The GitHub release page opens in your browser. Download and run the installer for your system.",
  "update.later": "Later",
  "update.now": "Download from GitHub",
  "update.view": "View the latest release on GitHub",
  "update.noNotes": "See the GitHub release page for what's new.",
  "update.summary": "You have {current}. The latest version is {latest}.",
  "update.checking": "Checking for updates…",
  "update.found": "New version {latest} available",
  "update.latest": "Up to date ({current})",
  "update.failed": "Couldn't check for updates",
  "update.openFailed": "Could not open the download page: {error}",
};

const texts: Record<UiLanguage, Record<TextKey, string>> = { zh: zhText, en: enText };
const savedLanguage = localStorage.getItem("language");
// Until the main process answers, start with the last choice or the system language.
let language: UiLanguage = savedLanguage === "zh" || savedLanguage === "en" ? savedLanguage
  : navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en";

function t(key: TextKey, values: Record<string, string | number> = {}): string {
  return texts[language][key].replace(/\{(\w+)\}/g, (match, name: string) => name in values ? String(values[name]) : match);
}

function applyLanguage(next: UiLanguage) {
  language = next;
  localStorage.setItem("language", next);
  document.documentElement.lang = next === "zh" ? "zh-CN" : "en";
  document.title = t("app.name");
  document.querySelectorAll<HTMLElement>("[data-i18n]").forEach(node => { node.textContent = t(node.dataset.i18n as TextKey); });
  document.querySelectorAll<HTMLElement>("[data-i18n-aria]").forEach(node => node.setAttribute("aria-label", t(node.dataset.i18nAria as TextKey)));
  document.querySelectorAll<HTMLElement>("[data-i18n-title]").forEach(node => { node.title = t(node.dataset.i18nTitle as TextKey); });
  element("#language-label").textContent = t("language.switch");
  renderUpdateStatus();
}

const element = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const button = (id: string) => element<HTMLButtonElement>(id);
const all = element<HTMLInputElement>("#all");
const entries = element("#entries");
const picker = element<HTMLDialogElement>("#picker");
const pattern = element<HTMLInputElement>("#pattern");
const selections = { files: new Set<string>(), allow: new Set<string>(), deny: new Set<string>() };
let active: PanelName = "files";
let list: ListName = "allow";
let data: DashboardState | undefined;
let busy = false;
let failure = "";

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function baseName(path: string): string {
  return path.split(navigator.userAgent.includes("Windows") ? /[\\/]/ : "/").filter(Boolean).pop() ?? path;
}

function selection() { return selections[active === "files" ? "files" : list]; }

// Temporary approvals disappear on their own, so the list says how long one still has.
function temporaryTag(expiresAt?: number) {
  if (expiresAt === undefined) return undefined;
  const minutes = Math.max(0, Math.ceil((expiresAt - Date.now()) / 60_000));
  const left = minutes < 60 ? t("temporary.minutes", { n: minutes })
    : t("temporary.hours", { n: Math.floor(minutes / 60) }) + (minutes % 60 ? " " + t("temporary.minutes", { n: minutes % 60 }) : "");
  return make("small", "temporary", t("temporary.tag", { left }));
}

function syncSelection() {
  const size = selection().size;
  const count = entries.childElementCount;
  all.disabled = busy || !count;
  all.checked = count > 0 && size === count;
  all.indeterminate = size > 0 && size < count;
  button("#remove").disabled = busy || !size;
  element("#selection").textContent = size ? t("common.selected", { n: size }) : "";
}

function selectionBox(id: string, name: string) {
  const check = make("input", "select-row");
  check.type = "checkbox";
  check.dataset.id = id;
  check.checked = selection().has(id);
  check.disabled = busy;
  check.setAttribute("aria-label", t("common.select", { name }));
  check.onchange = () => {
    if (check.checked) selection().add(id);
    else selection().delete(id);
    syncSelection();
  };
  return check;
}

function directoryRow(dir: DirectoryItem) {
  const row = make("div", "entry");
  const open = make("button", "dir-select");
  open.type = "button";
  open.title = t("files.open", { path: dir.path });
  open.disabled = busy;
  open.onclick = () => void perform(() => window.desktop.openDirectory(dir.path));
  const tile = make("span", "tile");
  tile.append(make("i", "icon folder"));
  const info = make("span", "entry-info");
  info.append(make("strong", "", baseName(dir.path)), make("code", "", dir.path));
  open.append(tile, info);
  row.append(selectionBox(dir.path, dir.path), open);
  const tag = temporaryTag(dir.expiresAt);
  if (tag) row.append(tag);
  for (const permission of ["read", "write"] as const) {
    const label = make("label", "permission");
    const check = make("input", "");
    const caption = permission === "read" ? t("files.read") : t("files.write");
    check.type = "checkbox";
    check.checked = dir[permission];
    check.disabled = busy;
    check.setAttribute("aria-label", dir.path + " " + caption);
    check.onchange = () => void perform(async () => {
      data = await window.desktop.setPermission(dir.path, permission, check.checked);
    });
    label.append(check, caption);
    row.append(label);
  }
  return row;
}

function commandRow(rule: CommandItem) {
  const row = make("label", "command-row");
  const text = "pattern" in rule ? rule.pattern : [rule.program, ...rule.args].join(" ");
  row.append(selectionBox(rule.id, text), make("code", "command-text", text));
  if ("cwd" in rule) row.append(make("small", "", t("commands.cwd", { cwd: rule.cwd })));
  const tag = temporaryTag(rule.expiresAt);
  if (tag) row.append(tag);
  return row;
}

function render() {
  // The main process owns the saved choice; follow it whenever it differs.
  if (data && data.language !== language) applyLanguage(data.language);
  if (guide.open) renderGuide();
  const files = active === "files";
  const commands = data?.commands ?? [];
  const dirs = data?.directories ?? [];
  document.body.dataset.module = active;
  document.querySelectorAll<HTMLButtonElement>("nav [data-module]").forEach((tab) => {
    if (tab.dataset.module === active) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
    tab.disabled = busy;
  });
  button("#language").disabled = busy || !data;
  element("header").hidden = element(".breadcrumb").hidden = element(".panel-heading").hidden = !files;
  element("#command-bar").hidden = element("#command-intro").hidden = files;
  const requests = element<HTMLInputElement>("#rule-requests");
  requests.disabled = busy || !data;
  requests.checked = data?.ruleRequests ?? false;
  button("#add").disabled = button("#new-rule").disabled = busy || !data;
  document.querySelectorAll<HTMLButtonElement>("[data-list]").forEach(tab => {
    tab.disabled = busy;
    tab.setAttribute("aria-pressed", String(tab.dataset.list === list));
    tab.querySelector(".count")!.textContent = String(commands.filter(rule => rule.list === tab.dataset.list).length);
  });
  element("#count").textContent = String(dirs.length);
  const scroll = entries.scrollTop;
  const rules = commands.filter(rule => rule.list === list);
  const ids = new Set(files ? dirs.map(dir => dir.path) : rules.map(rule => rule.id));
  for (const id of selection()) if (!ids.has(id)) selection().delete(id);
  entries.replaceChildren(...(files ? dirs.map(directoryRow) : rules.map(commandRow)));
  entries.hidden = ids.size === 0;
  entries.scrollTop = scroll;
  element("#empty").hidden = ids.size > 0;
  element(".empty-glyph").hidden = !files;
  element("#empty strong").textContent = !data ? t("status.loadingGrants") : files ? t("files.empty")
    : t(list === "allow" ? "commands.emptyAllow" : "commands.emptyDeny");
  element("#empty p").textContent = data && files ? t("files.emptyHint") : "";
  syncSelection();

  const fs = data?.filesystem;
  const error = failure || data?.webError || (files && fs?.state === "error" ? fs.message : "");
  element("#feedback").hidden = !error;
  element("#feedback span").textContent = error;
  button("#retry").hidden = !!data && !(files && fs?.state === "error");
  button("#retry").disabled = busy;
  const stateLabel = fs?.state === "ready" ? t("status.ready") : fs?.state === "paused" ? t("status.paused")
    : fs ? t("status.error") : t("status.loading");
  element("#side-status").textContent = stateLabel;
  element(".sidebar-status").dataset.state = fs?.state;
  element("#status").textContent = busy ? t("common.working") : "";
  // The footer carries the released version of this app; the services it runs stay in the tooltip.
  const version = button("#version");
  version.textContent = data ? "v" + data.appVersion : t("version.loading");
  version.disabled = busy || !data;
  version.title = fs?.state === "ready"
    ? `${t("version.check")} · Filesystem MCP ${fs.serverVersion} · Node.js ${fs.nodeVersion}`
    : t("version.check");
}

function message(error: unknown) {
  return error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "") : String(error);
}

async function perform(action: () => Promise<void>) {
  if (busy) return;
  busy = true;
  failure = "";
  render();
  try {
    await action();
  } catch (error) {
    failure = message(error);
  } finally {
    busy = false;
    render();
  }
}

document.querySelectorAll<HTMLButtonElement>("nav button, [data-list]").forEach((tab) => {
  tab.onclick = () => {
    if (tab.dataset.list) list = tab.dataset.list as ListName;
    else active = tab.dataset.module as PanelName;
    failure = "";
    render();
    entries.scrollTop = 0;
  };
});

const guide = element<HTMLDialogElement>("#guide");
const clientFormat = element<HTMLSelectElement>("#client-format");
const locations: Record<string, TextKey> = {
  claude: "guide.claude",
  cursor: "guide.cursor",
  vscode: "guide.vscode",
  other: "guide.otherHint",
};

function renderGuide() {
  const format = clientFormat.value;
  element("#web-guide").hidden = format !== "web";
  element("#stdio-guide").hidden = format === "web";
  if (format === "web") {
    element("#direct-origins").replaceChildren(...(data?.webOrigins ?? []).map(origin => {
      const label = make("label", "");
      const check = make("input", "");
      check.type = "checkbox";
      check.checked = data?.directOrigins?.includes(origin) ?? false;
      check.disabled = busy;
      check.onchange = async () => {
        const enabled = check.checked;
        await perform(async () => { data = await window.desktop.setDirectOrigin(origin, enabled); });
        renderGuide();
      };
      label.append(check, document.createTextNode(origin));
      const row = make("div", "");
      row.append(label);
      return row;
    }));
    return;
  }
  element("#config-location").textContent = t(locations[format]);
  const config = data?.connection;
  const server = format === "vscode" ? { type: "stdio", ...config } : config;
  const key = format === "vscode" ? "servers" : "mcpServers";
  element("#client-config").textContent = config
    ? JSON.stringify({ [key]: { "mcp-file-cmd": server } }, null, 2)
    : t("guide.noConfig");
  button("#copy-config").disabled = !config;
  element("#copy-status").textContent = "";
}

button("#language").onclick = () => void perform(async () => {
  data = await window.desktop.setLanguage(language === "zh" ? "en" : "zh");
});
button("#quit-app").onclick = () => window.desktop.quit();
button("#open-guide").onclick = () => { renderGuide(); guide.showModal(); };
button("#close-guide").onclick = () => guide.close();
clientFormat.onchange = renderGuide;
button("#copy-url").onclick = async () => {
  const status = element("#url-status");
  try {
    await navigator.clipboard.writeText(element("#web-url").textContent!);
    status.textContent = t("common.copied");
  } catch {
    status.textContent = t("guide.copyUrlFailed");
  }
};
button("#copy-config").onclick = async () => {
  try {
    await navigator.clipboard.writeText(element("#client-config").textContent!);
    element("#copy-status").textContent = t("common.copied");
  } catch {
    element("#copy-status").textContent = t("guide.copyConfigFailed");
  }
};

all.onchange = () => {
  selection().clear();
  if (all.checked) entries.querySelectorAll<HTMLInputElement>(".select-row").forEach(check => selection().add(check.dataset.id!));
  render();
};
button("#remove").onclick = () => void perform(async () => {
  data = await window.desktop.remove(active, [...selection()]);
});
button("#retry").onclick = () => void perform(async () => {
  data = await (data ? window.desktop.retry() : window.desktop.load());
});
button("#add").onclick = () => void perform(async () => { data = await window.desktop.addDirectories(); });
element<HTMLInputElement>("#rule-requests").onchange = event => {
  const enabled = (event.currentTarget as HTMLInputElement).checked;
  void perform(async () => { data = await window.desktop.setRuleRequests(enabled); });
};
window.desktop.onRulesChanged(() => {
  void window.desktop.load().then(state => { data = state; render(); }).catch(error => { failure = message(error); render(); });
});
button("#new-rule").onclick = () => {
  pattern.value = "";
  element<HTMLInputElement>(`input[name=list][value=${list}]`).checked = true;
  element("#rule-error").hidden = true;
  button("#confirm").disabled = true;
  picker.showModal();
  pattern.focus();
};
button("#cancel").onclick = () => picker.close();
pattern.oninput = () => {
  button("#confirm").disabled = !pattern.value.trim();
  element("#rule-error").hidden = true;
};
element<HTMLFormElement>("#rule-form").onsubmit = event => {
  event.preventDefault();
  const target = element<HTMLInputElement>("input[name=list]:checked").value as ListName;
  const input = pattern.value;
  button("#confirm").disabled = true;
  void perform(async () => {
    try {
      data = await window.desktop.addRule(target, input);
      list = target;
      picker.close();
    } catch (error) {
      element("#rule-error").textContent = message(error);
      element("#rule-error").hidden = false;
    } finally {
      button("#confirm").disabled = !pattern.value.trim();
    }
  });
};
// Release notes come from GitHub, so every line is inserted as text, never as markup.
const updateDialog = element<HTMLDialogElement>("#update");
const updateNote = element("#update-note");

// The result of the last check, kept so it can follow a language switch. The link leads to the
// download page, also when the check failed: the user can always look for themselves.
interface UpdateStatus {
  text: TextKey;
  values?: Record<string, string>;
  state?: "update" | "error";
  detail?: string;
  link?: TextKey;
}
let updateStatus: UpdateStatus | undefined;

function renderUpdateStatus() {
  updateNote.textContent = updateStatus ? t(updateStatus.text, updateStatus.values) : "";
  updateNote.title = updateStatus?.detail ?? "";
  updateNote.dataset.state = updateStatus?.state ?? "";
  const link = updateStatus?.link;
  button("#open-release").hidden = !link;
  button("#open-release").textContent = link ? t(link) : "";
}

function setUpdateStatus(next: UpdateStatus) {
  updateStatus = next;
  renderUpdateStatus();
}

function openRelease() {
  void window.desktop.openRelease().catch(error =>
    setUpdateStatus({ text: "update.openFailed", values: { error: message(error) }, state: "error", link: "update.view" }));
}

function renderNotes(notes: string) {
  const lines = notes.split("\n").map(line => line.trim()).filter(Boolean);
  element("#update-notes").replaceChildren(...(lines.length ? lines : [t("update.noNotes")]).map(line => {
    const heading = /^#{1,6}\s+/.test(line);
    const text = line.replace(/^#{1,6}\s+/, "").replace(/^[-*+]\s+/, "• ");
    return make("p", heading ? "notes-heading" : "notes-line", text);
  }));
}

function showUpdate(info: UpdateInfo) {
  element("#update-summary").textContent = t("update.summary", { current: info.current, latest: info.latest });
  renderNotes(info.notes);
  if (!updateDialog.open) updateDialog.showModal();
}

button("#version").onclick = () => void perform(async () => {
  setUpdateStatus({ text: "update.checking" });
  try {
    const info = await window.desktop.checkUpdate();
    if (info.newer) {
      setUpdateStatus({ text: "update.found", values: { latest: info.latest }, state: "update", link: "update.now" });
      showUpdate(info);
    } else {
      setUpdateStatus({ text: "update.latest", values: { current: info.current } });
    }
  } catch (error) {
    setUpdateStatus({ text: "update.failed", state: "error", detail: message(error), link: "update.view" });
  }
});
button("#open-release").onclick = openRelease;
button("#close-update").onclick = button("#update-later").onclick = () => updateDialog.close();
button("#update-now").onclick = () => {
  updateDialog.close();
  openRelease();
};

applyLanguage(language);
void perform(async () => { data = await window.desktop.load(); });
