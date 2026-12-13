<div align="center">

# Mcp-File-CMD

**让浏览器中的聊天应用，安全访问你授权的本机目录与命令**

[![version](https://img.shields.io/badge/version-0.5.0-blue?style=flat-square)](https://github.com/kamike/Mcp-File-CMD/releases/latest)
[![node](https://img.shields.io/badge/Node.js-%E2%89%A524-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](.nvmrc)
[![electron](https://img.shields.io/badge/Electron-42-47848F?style=flat-square&logo=electron&logoColor=white)](package.json)
[![typescript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white)](tsconfig.json)
[![platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey?style=flat-square)](https://github.com/kamike/Mcp-File-CMD/releases/latest)

**中文** · [English](README.en.md)

</div>

---

Mcp-File-CMD 是一个基于 **Electron** 和 **TypeScript** 的本地桌面助手原型，目标是让浏览器中的聊天应用访问用户授权的本机目录。桌面首页可管理**文件目录**和**命令规则**的本机授权。

> [!NOTE]
> 设计思路与演进路线见 [项目规划](a-doc/01-local-desktop-mcp.md)。

### 目录

| 章节 | 内容 |
| :-- | :-- |
| [🚀 快速开始](#-快速开始) | 环境要求、安装与首次授权 |
| [📦 安装包与发布](#-安装包与发布) | 下载渠道、打包命令、发布流程 |
| [🪟 Windows 升级、卸载和退出](#-windows-升级卸载和退出) | 托盘行为与旧版卸载器修复 |
| [🔌 接入其他 MCP 客户端](#-接入其他-mcp-客户端) | LibreChat 网页与本机 stdio |
| [⚙️ 文件服务如何运行](#️-文件服务如何运行) | 权限路由与命令规则机制 |
| [📚 官方 Filesystem MCP 源码](#-官方-filesystem-mcp-源码) | 上游源码获取方式 |

---

## 🚀 快速开始

> [!IMPORTANT]
> 需要 **Node.js 24 或更高版本**和 **npm**。有 nvm 时，可先用 `nvm install` 和 `nvm use` 加载 `.nvmrc` 指定的版本。

在项目根目录运行以下命令：

```sh
npm ci --registry=https://registry.npmjs.org
npm start
```

### 首次授权

<table>
<tr>
<th align="left" width="180">面板</th>
<th align="left">操作步骤</th>
</tr>
<tr>
<td><b>📁 文件 MCP</b></td>
<td>点击「<b>授权目录</b>」，在系统选择框中选择一个或多个目录。新增目录默认勾选<b>读</b>、<b>写</b>，可在每行右侧分别调整。</td>
</tr>
<tr>
<td><b>⌨️ 命令MCP</b></td>
<td>点击「<b>添加规则</b>」，输入命令模式并选择<b>白名单</b>或<b>黑名单</b>。</td>
</tr>
</table>

> [!TIP]
> 两份列表均可**滚动**、**全选**和**批量移除**，重启后恢复授权。

### 检查更新

窗口底部显示当前安装的版本，如 `v0.5.0`。**点击版本号**会向 GitHub 请求一次最新发布：有新版本时弹框展示**更新日志**，点击「**更新**」在浏览器打开对应版本的下载页面；已是最新版本或连接失败时，只在底部提示一行。应用**不会自动检查或自动下载**。

### 常用命令

| 命令 | 用途 |
| :-- | :-- |
| `npm start` 或 `npm run dev` | 编译 TypeScript 并打开桌面窗口 |
| `npm run typecheck` | 检查 TypeScript 类型 |
| `npm run build` | 编译到 `dist/` |

---

## 📦 安装包与发布

在 **[GitHub Releases](https://github.com/kamike/Mcp-File-CMD/releases/latest)** 下载对应平台的安装包：

| 平台 | 格式 | 适用范围 |
| :-- | :-- | :-- |
| 🪟 **Windows** | `.exe` | x64 |
| 🍎 **macOS** | `.dmg` | Apple Silicon / Intel |
| 🐧 **Linux** | `.deb` | x64，适用于 Debian、Ubuntu |

应用版本来自 `package.json`。以后改版时运行 `npm version <版本号> --no-git-tag-version`，会同时更新 `package.json` 和 `package-lock.json`。

### 本地打包命令

| 运行环境 | 命令 | 产物 |
| :-- | :-- | :-- |
| macOS | `npm run dist:mac` | 当前架构的 `.dmg` |
| macOS | `npm run dist:mac -- --arm64 --x64` | Apple Silicon 与 Intel 两个 `.dmg` |
| Windows / macOS | `npm run dist:win` | Windows x64 `.exe` 安装包 |
| Linux x64 | `npm run dist:linux` | `.deb` 安装包 |

安装包均位于 `release/`。Windows 安装与启动需要在 Windows 上验证。

> [!WARNING]
> 当前构建**未配置** Apple Developer ID 签名、公证或 Windows Authenticode 签名。用户打开安装包或应用时，系统可能显示安全提示。

<details>
<summary><b>📤 在 Mac 上发布 GitHub Release（点击展开完整流程）</b></summary>

<br>

**1. 确认环境与分支**

在项目根目录使用 Node.js 24 和有仓库写权限的 GitHub 账号。先运行 `git status -sb` 和 `git pull --ff-only origin main`，确认当前在 `main` 且已同步。

> 以下命令以发布 `0.3.0` 为例，发新版时替换版本号。

**2. 更新版本并运行检查**

在 `.github/release-notes/v0.3.0.md` 写好更新内容。如果要先在本机试装 Mac 包，运行 `npm run dist:mac -- --arm64 --x64`，两个 `.dmg` 会生成在 `release/`。

```sh
npm version 0.3.0 --no-git-tag-version
npm ci
npm run typecheck
npm run build
node --test tests/*.test.cjs
```

**3. 提交、打标签并推送**

将标签打到要发布的提交上，再推送分支和标签。其他需要随版本发布的改动也应先提交。

```sh
git add package.json package-lock.json .github/release-notes/v0.3.0.md
git commit -m "Release v0.3.0"
git tag -a v0.3.0 -m "Release v0.3.0"
git push origin main
git push origin v0.3.0
```

**4. 跟踪自动构建**

打开工作流 **Build and publish installers** 中 `v0.3.0` 的运行记录。三个系统的构建和 Windows 升级、卸载测试通过后，Actions 会创建 Release 并上传两个 macOS `.dmg`、Windows x64 `.exe` 和 Linux amd64 `.deb`。如果运行失败，可打开失败步骤查看日志并重跑失败的任务。

🔗 [GitHub Actions](https://github.com/kamike/Mcp-File-CMD/actions/workflows/release.yml)

**5. 核对发布产物**

在 Releases 中打开对应版本，检查 **Assets** 下四个安装包的版本和架构。

需要通过网页补建 Release 时，先确认自动发布任务已结束、同标签的 Release 尚未创建且四个安装包已构建。到 **Releases → Draft a new release** 选择已有标签，填写标题和发布说明，在 **Assets** 上传四个安装包，再点击 **Publish release**。

🔗 [GitHub Releases](https://github.com/kamike/Mcp-File-CMD/releases)

</details>

---

## 🪟 Windows 升级、卸载和退出

从 **v0.3.0** 起，关闭窗口后可在任务栏通知区域（含「显示隐藏的图标」）点击 Mcp-File-CMD 重新打开，也可从开始菜单重新打开。

要停止桌面 HTTP 服务并退出：

- 在窗口点击「**退出软件**」
- 或右键托盘图标选择「**退出 Mcp-File-CMD**」

> [!NOTE]
> 外部客户端单独启动的 stdio 服务由该客户端管理，升级前请先断开对应连接。

<details>
<summary><b>🔧 旧版卸载器校验失败的修复办法</b></summary>

<br>

**GitHub v0.1.0**

该版本的安装包内置了一个 NSIS 校验失败的卸载器，直接卸载和覆盖升级均会用到它。遇到此问题，**结束旧版后直接运行 v0.3.0 安装包**。安装程序按 SHA-256 识别并替换该旧卸载器，再走常规升级流程。

若只想移除软件，升级完成后到 Windows「**设置 → 应用 → 已安装的应用**」卸载即可。旧版没有退出按钮，可在任务管理器中核对安装路径后结束 Mcp-File-CMD 的进程。

**GitHub v0.2.0**

该版本的内置卸载器通过 NSIS 校验。如果已安装的 **v0.2.0** 在卸载时仍出现完整性错误，可用 7-Zip 打开官方下载的同版本安装包，提取其中的 `Uninstall Mcp-File-CMD.exe`。在 PowerShell 用 `Get-FileHash -Algorithm SHA256 '文件路径'` 核对下面两个值，吻合后把提取的卸载器复制到该应用安装目录，替换同名文件，再从 Windows 设置重试。

| GitHub v0.2.0 文件 | SHA-256 |
| :-- | :-- |
| `mcp-file-cmd-0.2.0-win-x64.exe` | `572f2ecc43a98045145ec662ba3eefc08f232210f724b09079b339dd19017737` |
| 内置的 `Uninstall Mcp-File-CMD.exe` | `b049e21d27b9caec2c9096389eda8fdf38c9a5e85d5b5da0db1faf1c77d9062f` |

> [!TIP]
> 授权配置位于用户数据目录，整个修复过程**无需删除配置或修改注册表**。

</details>

---

## 🔌 接入其他 MCP 客户端

### 🌐 LibreChat 网页（本机 HTTP）

启动应用后会在 **`http://localhost:17329/mcp`** 监听。在「文件 MCP」中授权目录。LibreChat 会自动检测服务，也可以在网页端的「配置」中粘贴连接指南里的地址。

在桌面端「连接指南」勾选当前站点，再在聊天中选择 **MCP-File-CMD**。已授权的目录和白名单命令可直接使用，无需逐轮或逐条确认。未勾选的站点无法使用工具。

默认允许的站点来源（Desktop web origins）：

```text
https://chat.ai2save.com
http://localhost:3080    http://127.0.0.1:3080
http://localhost:3091    http://127.0.0.1:3091
```

> [!TIP]
> 其他部署可在启动桌面端时用 `LIBRECHAT_WEB_ORIGINS` 指定其他完整站点来源，多个来源用**逗号**分隔。

### 💻 本机客户端（stdio）

打开侧栏的「**连接指南**」，选择 Claude Desktop、Cursor、VS Code 或其他支持本机 stdio 的客户端。复制本机生成的配置，按说明合并到客户端并重新连接。

外部客户端通过 stdio 启动自己的文件服务进程，使用工具台保存的目录权限，**桌面窗口可以关闭**。

---

## ⚙️ 文件服务如何运行

### 权限路由

Electron 主进程通过 stdio 启动官方 **Filesystem MCP 2.4.2**。每次调用根据工具所需的**读**、**写**或**读写**权限路由到对应的目录集合，服务以 `--confine-roots` 限制范围。

- 目录权限**包含子目录**，多个授权覆盖同一路径时**累加**
- 更新权限后**重启服务**；所有目录均无权限时**暂停**

本机配置保存在 Electron 用户数据目录的 `local-grants.json`。旧版目录保留只读权限，旧版命令保留程序、参数及工作目录限制。

### 命令规则

新命令规则使用**空格**分隔程序和参数，末尾独立的 `*` 匹配零或多个参数。例如白名单 `git *` 和黑名单 `git push *` 可同时存在：

> [!IMPORTANT]
> **黑名单优先**，未匹配白名单时**默认拒绝**。

可用的客户端工具：

| 工具 | 作用 |
| :-- | :-- |
| `list_command_rules` | 读取白名单与黑名单两份名单 |
| `check_command_rule` | 检查程序、参数和工作目录 |
| `request_command_rule` | 申请新规则，**默认开启**，逐条确认 |
| `run_command` | 在已授权读写目录运行白名单命令 |
| `read_command_result` | 查询长命令的执行结果 |

「命令MCP」的**允许 AI 客户端申请命令规则或目录权限**默认**已勾选**，可随时取消。开启时桌面会显示**来源**、**命令模式**、**名单**和**原因**，只有确认后才保存。新增白名单需选择「永久加入白名单」。普通执行请求不会触发申请，未匹配白名单或命中黑名单时直接拒绝。

使用 `run_command` 时，每次在前台核对来源、程序和参数。短命令直接返回退出码和输出，长命令用 `read_command_result` 查询。

> [!WARNING]
> 命令以**当前系统用户身份**运行，工作目录**不会**限制程序访问其他路径。

点击已授权目录的图标、名称或路径可打开系统文件管理器。

---

## 📚 官方 Filesystem MCP 源码

`package-lock.json` 锁定了官方发布包 `@modelcontextprotocol/server-filesystem@2.4.2`。要本地阅读对应的 TypeScript 源码，可以下载上游 `v2.7.0` 的固定提交，文件位于解压后的 `src/filesystem/`。

```sh
mkdir -p .dev/upstream/servers-v2.7.0
curl -fL https://codeload.github.com/modelcontextprotocol/servers/tar.gz/e849e7cd19678b358ec1cd0465a74e122b6443c1 \
  -o .dev/upstream/servers-v2.7.0.tar.gz
tar -xzf .dev/upstream/servers-v2.7.0.tar.gz --strip-components 1 -C .dev/upstream/servers-v2.7.0
```

🔗 [官方源码](https://github.com/modelcontextprotocol/servers/tree/e849e7cd19678b358ec1cd0465a74e122b6443c1/src/filesystem) · [npm 发布包](https://www.npmjs.com/package/@modelcontextprotocol/server-filesystem/v/2.4.2)
