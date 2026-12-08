# Mcp-File-CMD

中文 · [English](README.en.md)

Mcp-File-CMD 是一个基于 Electron 和 TypeScript 的本地桌面助手原型，目标是让浏览器中的聊天应用访问用户授权的本机目录。桌面首页可管理文件目录和 CMD 命令规则的本机授权。 [项目规划](a-doc/01-local-desktop-mcp.md)

## 快速开始

需要 Node.js 24 或更高版本和 npm。在项目根目录运行以下命令。有 nvm 时，可先用 `nvm install` 和 `nvm use` 加载 `.nvmrc` 指定的版本。

```sh
npm ci --registry=https://registry.npmjs.org
npm start
```

首次打开时，在「文件 MCP」点击「授权目录」，可在系统选择框中选择一个或多个目录。新增目录默认勾选读、写，可在每行右侧分别调整。切换到「CMD 命令 MCP」，点击「添加规则」，输入命令模式并选择白名单或黑名单。两份列表均可滚动、全选和批量移除，重启后恢复授权。

| 命令 | 用途 |
| --- | --- |
| `npm start` 或 `npm run dev` | 编译 TypeScript 并打开桌面窗口 |
| `npm run typecheck` | 检查 TypeScript 类型 |
| `npm run build` | 编译到 `dist/` |

## 安装包与发布

在 [GitHub Releases](https://github.com/kamike/Mcp-File-CMD/releases/latest) 下载 Windows x64 `.exe`、macOS Apple Silicon 或 Intel `.dmg`，以及适用于 Debian、Ubuntu 的 Linux x64 `.deb`。

应用版本来自 `package.json`。以后改版时运行 `npm version <版本号> --no-git-tag-version`，会同时更新 `package.json` 和 `package-lock.json`。

- 在 macOS 上运行 `npm run dist:mac`，为当前架构生成 `.dmg`。要同时打包 Apple Silicon 和 Intel，运行 `npm run dist:mac -- --arm64 --x64`。
- 在 Windows 或 macOS 上运行 `npm run dist:win`，生成 Windows x64 `.exe` 安装包。安装包位于 `release/`，Windows 安装与启动需要在 Windows 上验证。
- 在 Linux x64 上运行 `npm run dist:linux`，在 `release/` 生成 `.deb` 安装包。

当前构建未配置 Apple Developer ID 签名、公证或 Windows Authenticode 签名。用户打开安装包或应用时，系统可能显示安全提示。

### 在 Mac 上发布 GitHub Release

1. 在项目根目录使用 Node.js 24 和有仓库写权限的 GitHub 账号。先运行 `git status -sb` 和 `git pull --ff-only origin main`，确认当前在 `main` 且已同步。以下命令以发布 `0.3.0` 为例，发新版时替换版本号。
2. 更新版本并运行检查，在 `.github/release-notes/v0.3.0.md` 写好更新内容。如果要先在本机试装 Mac 包，运行 `npm run dist:mac -- --arm64 --x64`，两个 `.dmg` 会生成在 `release/`。

   ```sh
   npm version 0.3.0 --no-git-tag-version
   npm ci
   npm run typecheck
   npm run build
   node --test tests/*.test.cjs
   ```

3. 提交版本和发布说明，将标签打到要发布的提交上，再推送分支和标签。其他需要随版本发布的改动也应先提交。

   ```sh
   git add package.json package-lock.json .github/release-notes/v0.3.0.md
   git commit -m "Release v0.3.0"
   git tag -a v0.3.0 -m "Release v0.3.0"
   git push origin main
   git push origin v0.3.0
   ```

4. 打开工作流 **Build and publish installers** 中 `v0.3.0` 的运行记录。三个系统的构建和 Windows 升级、卸载测试通过后，Actions 会创建 Release 并上传两个 macOS `.dmg`、Windows x64 `.exe` 和 Linux amd64 `.deb`。如果运行失败，可打开失败步骤查看日志并重跑失败的任务。 [GitHub Actions](https://github.com/kamike/Mcp-File-CMD/actions/workflows/release.yml)
5. 在 Releases 中打开对应版本，检查 **Assets** 下四个安装包的版本和架构。需要通过网页补建 Release 时，先确认自动发布任务已结束、同标签的 Release 尚未创建且四个安装包已构建。到 **Releases → Draft a new release** 选择已有标签，填写标题和发布说明，在 **Assets** 上传四个安装包，再点击 **Publish release**。 [GitHub Releases](https://github.com/kamike/Mcp-File-CMD/releases)

### Windows 升级、卸载和退出

从 v0.3.0 起，关闭窗口后可在任务栏通知区域（含「显示隐藏的图标」）点击 Mcp-File-CMD 重新打开，也可从开始菜单重新打开。要停止桌面 HTTP 服务并退出，在窗口点击「退出软件」，或右键托盘图标选择「退出 Mcp-File-CMD」。外部客户端单独启动的 stdio 服务由该客户端管理，升级前请先断开对应连接。

GitHub v0.1.0 的安装包内置了一个 NSIS 校验失败的卸载器，直接卸载和覆盖升级均会用到它。遇到此问题，结束旧版后直接运行 v0.3.0 安装包。安装程序按 SHA-256 识别并替换该旧卸载器，再走常规升级流程。若只想移除软件，升级完成后到 Windows「设置 → 应用 → 已安装的应用」卸载即可。旧版没有退出按钮，可在任务管理器中核对安装路径后结束 Mcp-File-CMD 的进程。

GitHub v0.2.0 的内置卸载器通过 NSIS 校验。如果已安装的 **v0.2.0** 在卸载时仍出现完整性错误，可用 7-Zip 打开官方下载的同版本安装包，提取其中的 `Uninstall Mcp-File-CMD.exe`。在 PowerShell 用 `Get-FileHash -Algorithm SHA256 '文件路径'` 核对下面两个值，吻合后把提取的卸载器复制到该应用安装目录，替换同名文件，再从 Windows 设置重试。授权配置位于用户数据目录，整个修复过程无需删除配置或修改注册表。

| GitHub v0.2.0 文件 | SHA-256 |
| --- | --- |
| `mcp-file-cmd-0.2.0-win-x64.exe` | `572f2ecc43a98045145ec662ba3eefc08f232210f724b09079b339dd19017737` |
| 内置的 `Uninstall Mcp-File-CMD.exe` | `b049e21d27b9caec2c9096389eda8fdf38c9a5e85d5b5da0db1faf1c77d9062f` |

## 接入其他 MCP 客户端

**LibreChat 网页（本机 HTTP）**。启动应用后会在 `http://localhost:17329/mcp` 监听。在「文件 MCP」中授权目录。LibreChat 会自动检测服务，也可以在网页端的「配置」中粘贴连接指南里的地址。在聊天中选择 MCP-File-CMD 后，首次调用文件工具时在桌面确认本站，授权在本次应用运行期间有效。

Desktop web origins: `https://chat.ai2save.com`, `http://localhost:3080`, `http://127.0.0.1:3080`, `http://localhost:3091`, `http://127.0.0.1:3091`. 其他部署可在启动桌面端时用 `LIBRECHAT_WEB_ORIGINS` 指定其他完整站点来源，多个来源用逗号分隔。

**本机客户端（stdio）**。打开侧栏的「连接指南」，选择 Claude Desktop、Cursor、VS Code 或其他支持本机 stdio 的客户端。复制本机生成的配置，按说明合并到客户端并重新连接。外部客户端通过 stdio 启动自己的文件服务进程，使用工具台保存的目录权限，桌面窗口可以关闭。

## 文件服务如何运行

Electron 主进程通过 stdio 启动官方 Filesystem MCP 2.4.2。每次调用根据工具所需的读、写或读写权限路由到对应的目录集合，服务以 `--confine-roots` 限制范围。目录权限包含子目录，多个授权覆盖同一路径时累加。更新权限后重启服务；所有目录均无权限时暂停。

本机配置保存在 Electron 用户数据目录的 `local-grants.json`。旧版目录保留只读权限，旧版命令保留程序、参数及工作目录限制。新命令规则使用空格分隔程序和参数，末尾独立的 `*` 匹配零或多个参数。例如白名单 `git *` 和黑名单 `git push *` 可同时存在，黑名单优先，未匹配白名单时默认拒绝。客户端可调用 `list_command_rules` 读取两份名单，用 `check_command_rule` 检查程序、参数和工作目录。网页的 `request_command_rule` 默认关闭。在「CMD 命令 MCP」开启申请后，桌面会显示来源、命令模式、名单和原因，只有确认后才保存。网页可使用 `run_command` 在已授权读写目录运行白名单命令，每次在前台核对来源、程序和参数。短命令直接返回退出码和输出，长命令用 `read_command_result` 查询。命令以当前系统用户身份运行，工作目录不会限制程序访问其他路径。点击已授权目录的图标、名称或路径可打开系统文件管理器。

## 官方 Filesystem MCP 源码

`package-lock.json` 锁定了官方发布包 `@modelcontextprotocol/server-filesystem@2.4.2`。要本地阅读对应的 TypeScript 源码，可以下载上游 `v2.7.0` 的固定提交。文件位于解压后的 `src/filesystem/`。 [官方源码](https://github.com/modelcontextprotocol/servers/tree/e849e7cd19678b358ec1cd0465a74e122b6443c1/src/filesystem) · [npm 发布包](https://www.npmjs.com/package/@modelcontextprotocol/server-filesystem/v/2.4.2)

```sh
mkdir -p .dev/upstream/servers-v2.7.0
curl -fL https://codeload.github.com/modelcontextprotocol/servers/tar.gz/e849e7cd19678b358ec1cd0465a74e122b6443c1 \
  -o .dev/upstream/servers-v2.7.0.tar.gz
tar -xzf .dev/upstream/servers-v2.7.0.tar.gz --strip-components 1 -C .dev/upstream/servers-v2.7.0
```
