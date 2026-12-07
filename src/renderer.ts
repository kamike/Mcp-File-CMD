type DashboardState = import("./filesystem-status").Dashboard;
type PanelName = import("./filesystem-status").ModuleName;
type ListName = import("./filesystem-status").RuleList;
type DirectoryItem = import("./filesystem-status").DirectoryGrant;
type CommandItem = import("./filesystem-status").CommandRule;
interface Window { desktop: import("./filesystem-status").DesktopAPI }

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

function syncSelection() {
  const size = selection().size;
  const count = entries.childElementCount;
  all.disabled = busy || !count;
  all.checked = count > 0 && size === count;
  all.indeterminate = size > 0 && size < count;
  button("#remove").disabled = busy || !size;
  element("#selection").textContent = size ? `已选 ${size} 项` : "";
}

function selectionBox(id: string, name: string) {
  const check = make("input", "select-row");
  check.type = "checkbox";
  check.dataset.id = id;
  check.checked = selection().has(id);
  check.disabled = busy;
  check.setAttribute("aria-label", "选择 " + name);
  check.onchange = () => {
    if (check.checked) selection().add(id);
    else selection().delete(id);
    syncSelection();
  };
  return check;
}

function directoryRow(dir: DirectoryItem) {
  const row = make("div", "entry");
  const select = make("label", "dir-select");
  const tile = make("span", "tile");
  tile.append(make("i", "icon folder"));
  const info = make("span", "entry-info");
  info.append(make("strong", "", baseName(dir.path)), make("code", "", dir.path));
  select.append(selectionBox(dir.path, dir.path), tile, info);
  row.append(select);
  for (const permission of ["read", "write"] as const) {
    const label = make("label", "permission");
    const check = make("input", "");
    const caption = permission === "read" ? "读" : "写";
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
  if ("cwd" in rule) row.append(make("small", "", "工作目录 · " + rule.cwd));
  return row;
}

function render() {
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
  element("header").hidden = element(".breadcrumb").hidden = element(".panel-heading").hidden = !files;
  element("#command-bar").hidden = files;
  button("#add").disabled = button("#new-rule").disabled = busy || !data;
  document.querySelectorAll<HTMLButtonElement>("[data-list]").forEach(tab => {
    tab.disabled = busy;
    tab.setAttribute("aria-pressed", String(tab.dataset.list === list));
    tab.querySelector("span")!.textContent = String(commands.filter(rule => rule.list === tab.dataset.list).length);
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
  element("#empty strong").textContent = !data ? "等待读取授权配置" : files ? "尚未授权目录"
    : (list === "allow" ? "白名单" : "黑名单") + "暂无规则";
  element("#empty p").textContent = data && files ? "点击「授权目录」，可一次选择多个文件夹。" : "";
  syncSelection();

  const fs = data?.filesystem;
  const error = failure || (files && fs?.state === "error" ? fs.message : "");
  element("#feedback").hidden = !error;
  element("#feedback span").textContent = error;
  button("#retry").hidden = !!data && !(files && fs?.state === "error");
  button("#retry").disabled = busy;
  const stateLabel = fs?.state === "ready" ? "文件服务运行中" : fs?.state === "paused" ? "文件服务已暂停" : fs ? "文件服务异常" : "等待读取配置";
  element("#side-status").textContent = stateLabel;
  element(".sidebar-status").dataset.state = fs?.state;
  element("#status").textContent = busy ? "正在处理…" : files && fs?.state === "ready"
    ? `Filesystem MCP ${fs.serverVersion} · Node.js ${fs.nodeVersion}` : "";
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
const locations: Record<string, string> = {
  claude: "在 Claude Desktop 的设置中打开「开发者 → 编辑配置」，将配置合并到 claude_desktop_config.json。",
  cursor: "在 Cursor 的 MCP 设置中添加自定义服务。项目配置可写入项目下的 .cursor/mcp.json。",
  vscode: "在项目中打开或创建 .vscode/mcp.json，将服务加入 servers，再从 MCP 服务列表启动。",
  other: "在客户端选择本地命令（stdio）。按下方条目填写 command，将 args 逐项添加，并按 env 设置环境变量。",
};

function renderGuide() {
  const format = clientFormat.value;
  element("#web-guide").hidden = format !== "web";
  element("#stdio-guide").hidden = format === "web";
  if (format === "web") {
    const web = data?.web;
    const origin = element<HTMLInputElement>("#web-origin");
    if (web) origin.value = web.origin;
    origin.disabled = !!web || busy;
    button("#web-toggle").textContent = web ? "停止网页连接" : "启动网页连接";
    button("#web-toggle").disabled = busy || !data;
    button("#web-check").hidden = !web;
    button("#web-check").disabled = busy;
    element("#web-diagnostic").textContent = web?.lastRequest ?? "";
    button("#copy-token").disabled = busy || !web;
    element("#web-status").textContent = failure || (web ? "网页连接已启动 · " + web.url : "网页连接未启动");
    return;
  }
  element("#config-location").textContent = locations[format];
  const config = data?.connection;
  const server = format === "vscode" ? { type: "stdio", ...config } : config;
  const key = format === "vscode" ? "servers" : "mcpServers";
  element("#client-config").textContent = config
    ? JSON.stringify({ [key]: { "mcp-file-cmd": server } }, null, 2)
    : "请先在工具台成功加载本机配置。";
  button("#copy-config").disabled = !config;
  element("#copy-status").textContent = "";
}

button("#open-guide").onclick = () => { renderGuide(); guide.showModal(); };
button("#close-guide").onclick = () => guide.close();
clientFormat.onchange = renderGuide;
button("#web-check").onclick = () => void perform(async () => { data = await window.desktop.load(); });
button("#web-toggle").onclick = () => void perform(async () => {
  element("#token-status").textContent = "";
  data = data?.web ? await window.desktop.stopWeb()
    : await window.desktop.startWeb(element<HTMLInputElement>("#web-origin").value.trim());
});
button("#copy-token").onclick = async () => {
  if (!data?.web) return;
  try {
    await window.desktop.copyWebToken();
    element("#token-status").textContent = "已复制，回到 LibreChat 粘贴。";
  } catch (error) {
    element("#token-status").textContent = "复制失败：" + message(error);
  }
};
button("#copy-config").onclick = async () => {
  try {
    await navigator.clipboard.writeText(element("#client-config").textContent!);
    element("#copy-status").textContent = "已复制";
  } catch {
    element("#copy-status").textContent = "请选中上方配置并手动复制。";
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
void perform(async () => { data = await window.desktop.load(); });
