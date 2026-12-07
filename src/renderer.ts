type DashboardState = import("./filesystem-status").Dashboard;
type PanelName = import("./filesystem-status").ModuleName;
interface Window { desktop: import("./filesystem-status").DesktopAPI }

const element = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const button = (id: string) => element<HTMLButtonElement>(id);
const all = element<HTMLInputElement>("#all");
const entries = element("#entries");
const picker = element<HTMLDialogElement>("#picker");
const selections = { files: new Set<string>(), commands: new Set<string>() };
let active: PanelName = "files";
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

function rows() {
  if (active === "files") return (data?.directories ?? []).map((path) => ({
    id: path, title: baseName(path), detail: path, context: "", tag: "只读",
  }));
  return (data?.commands ?? []).map((rule) => ({
    id: rule.id, title: rule.name, detail: [rule.program, ...rule.args].join(" "),
    context: "工作目录 · " + rule.cwd, tag: "固定参数",
  }));
}

function syncSelection() {
  const size = selections[active].size;
  const count = entries.childElementCount;
  all.disabled = busy || !count;
  all.checked = count > 0 && size === count;
  all.indeterminate = size > 0 && size < count;
  button("#remove").disabled = busy || !size;
  element("#selection").textContent = size ? `已选 ${size} 项` : "";
}

function render() {
  const files = active === "files";
  const title = files ? "文件 MCP" : "CMD 命令 MCP";
  const noun = files ? "目录" : "命令";
  const icon = files ? "folder" : "terminal";
  document.body.dataset.module = active;
  document.querySelectorAll<HTMLButtonElement>("nav [data-module]").forEach((tab) => {
    if (tab.dataset.module === active) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
    tab.disabled = busy;
  });
  element("#crumb").textContent = element("#title").textContent = title;
  element("#description").textContent = files ? "选择允许文件服务只读访问的本机目录。" : "为指定工作目录授权程序和固定参数。";
  element(".hero-art i").className = element(".empty-glyph i").className = "icon " + icon;
  element("#add-label").textContent = "授权" + noun;
  button("#add").disabled = busy || !data;
  element("#list-title").textContent = "已授权" + noun;
  const items = rows();
  element("#count").textContent = String(items.length);
  const scroll = entries.scrollTop;
  const selected = selections[active];
  const ids = new Set(items.map((row) => row.id));
  for (const id of selected) if (!ids.has(id)) selected.delete(id);
  entries.replaceChildren(...items.map((row) => {
    const label = make("label", "entry");
    const check = make("input", "");
    check.type = "checkbox";
    check.checked = selected.has(row.id);
    check.disabled = busy;
    check.addEventListener("change", () => {
      if (check.checked) selected.add(row.id);
      else selected.delete(row.id);
      syncSelection();
    });
    const tile = make("span", "tile");
    tile.append(make("i", "icon " + icon));
    const info = make("span", "entry-info");
    info.append(make("strong", "", row.title), make("code", "", row.detail));
    if (row.context) info.append(make("small", "", row.context));
    label.append(check, tile, info, make("span", "tag", row.tag));
    return label;
  }));
  entries.hidden = !items.length;
  entries.scrollTop = scroll;
  element("#empty").hidden = items.length > 0;
  element("#empty strong").textContent = !data ? "等待读取授权配置" : "尚未授权" + noun;
  element("#empty p").textContent = !data ? "" : (files ? "点击「授权目录」，可一次选择多个文件夹。" : "点击「授权命令」，选择工作目录和允许的命令。");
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
    ? `Filesystem MCP ${fs.serverVersion} · Node.js ${fs.nodeVersion} · 只读访问`
    : data && !files ? "命令授权保存在本机" : "";
}

async function perform(action: () => Promise<void>) {
  if (busy) return;
  busy = true;
  failure = "";
  render();
  try {
    await action();
  } catch (error) {
    failure = error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "") : String(error);
  } finally {
    busy = false;
    render();
  }
}

document.querySelectorAll<HTMLButtonElement>("nav button").forEach((tab) => {
  tab.onclick = () => {
    active = tab.dataset.module as PanelName;
    failure = "";
    render();
    entries.scrollTop = 0;
  };
});

all.onchange = () => {
  selections[active].clear();
  if (all.checked) for (const item of rows()) selections[active].add(item.id);
  render();
};
button("#remove").onclick = () => void perform(async () => {
  data = await window.desktop.remove(active, [...selections[active]]);
});
button("#retry").onclick = () => void perform(async () => {
  data = await (data ? window.desktop.retry() : window.desktop.load());
});

button("#add").onclick = () => void perform(async () => {
  if (active === "files") {
    data = await window.desktop.addDirectories();
    return;
  }
  const choices = await window.desktop.chooseCommands();
  if (!choices) return;
  element("#cwd").textContent = choices.cwd;
  const options = element("#options");
  options.replaceChildren();
  for (const preset of choices.presets) {
    const label = make("label", "option");
    const check = make("input", "");
    check.type = "checkbox";
    check.value = preset.key;
    const info = make("span", "entry-info");
    info.append(make("strong", "", preset.name), make("code", "", [preset.program, ...preset.args].join(" ")));
    label.append(check, info);
    options.append(label);
  }
  if (!choices.presets.length) options.append(make("p", "", "未检测到可用预设程序（git、whoami）。"));
  button("#confirm").disabled = true;
  picker.showModal();
});
element("#options").onchange = () => { button("#confirm").disabled = !document.querySelector("#options input:checked"); };
button("#cancel").onclick = () => picker.close();
button("#confirm").onclick = () => {
  const keys = Array.from(document.querySelectorAll<HTMLInputElement>("#options input:checked"), (input) => input.value);
  picker.close();
  void perform(async () => { data = await window.desktop.grantCommands(keys); });
};
void perform(async () => { data = await window.desktop.load(); });
