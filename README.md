<div align="center">

# Mcp-File-CMD

**让浏览器里的 AI 聊天，安全地读写你授权的本机文件、执行你允许的命令**

[![version](https://img.shields.io/github/v/release/kamike/Mcp-File-CMD?style=flat-square&label=version&color=blue)](https://github.com/kamike/Mcp-File-CMD/releases/latest)
[![node](https://img.shields.io/badge/Node.js-%E2%89%A524-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](.nvmrc)
[![electron](https://img.shields.io/badge/Electron-42-47848F?style=flat-square&logo=electron&logoColor=white)](package.json)
[![platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey?style=flat-square)](https://github.com/kamike/Mcp-File-CMD/releases/latest)

**中文** · [English](README.en.md)

</div>

---

## 🎯 适用场景

网页版 AI 聊天（如 LibreChat）运行在浏览器里，**碰不到你电脑上的文件和终端**。Mcp-File-CMD 是一个装在本机的桌面小工具，在本机提供 MCP 服务，由你决定 AI 能访问什么：

| 场景 | 例子 |
| :-- | :-- |
| 📂 **让网页 AI 处理本机文件** | 「读一下 `D:\项目\需求.md`，整理成表格写到 `总结.md`」 |
| 🛠️ **让 AI 帮你跑命令** | 只允许 `git *`、`npm *`，AI 就能看提交记录、装依赖、跑测试 |
| 🔒 **权限收得紧** | 只开放指定目录、白名单里的命令；黑名单优先，没匹配上就拒绝 |
| 🙋 **AI 缺权限时先来问你** | AI 可以申请新目录或新命令，桌面弹窗显示来源和原因，**你点了允许才生效**，默认临时 2 小时 |
| 💻 **本机客户端也能用** | Claude Desktop、Cursor、VS Code 等走 stdio 接入，共用同一套授权 |

> [!WARNING]
> 命令以**当前系统用户身份**运行，工作目录**不会**限制程序访问其他路径。请只把可信的命令加入白名单。

## 🖼️ 软件截图

| 文件 MCP：授权目录，分别控制读 / 写 | 命令MCP：白名单 / 黑名单 / AI 申请开关 |
| :-: | :-: |
| <img src="a-doc/images/%E7%95%8C%E9%9D%A2%E6%88%AA%E5%9B%BEfile.png" alt="文件 MCP 界面" width="420"> | <img src="a-doc/images/%E7%95%8C%E9%9D%A2%E6%88%AA%E5%9B%BEcmd.png" alt="命令MCP 界面" width="420"> |

---

## 🚀 快速上手

**1. 安装**：在 [GitHub Releases](https://github.com/kamike/Mcp-File-CMD/releases/latest) 下载安装包——Windows `.exe`（x64）、macOS `.dmg`（Apple Silicon / Intel）、Linux `.deb`（x64）。

> [!NOTE]
> 安装包暂未签名，首次打开时系统可能弹出安全提示。

**2. 授权**

- **文件 MCP** → 「授权目录」，可多选。新目录默认勾选读、写，可逐行调整。
- **命令MCP** → 「添加规则」，如白名单 `git *`、黑名单 `git push *`。末尾的 `*` 匹配任意参数。

**3. 连接 AI 客户端**：打开侧栏「连接指南」。

| 客户端 | 接入方式 |
| :-- | :-- |
| 🌐 **LibreChat 网页** | 地址 `http://localhost:17329/mcp`。在连接指南里**勾选该站点**，再在聊天中选择 **MCP-File-CMD**。未勾选的站点无法调用工具 |
| 💻 **Claude Desktop / Cursor / VS Code 等** | 复制连接指南生成的 stdio 配置，合并到客户端后重连。之后桌面窗口可以关闭 |

默认允许的网页来源：`https://chat.ai2save.com`、`http://localhost:3080`、`http://127.0.0.1:3080`、`http://localhost:3091`、`http://127.0.0.1:3091`。其他部署可在启动时用环境变量 `LIBRECHAT_WEB_ORIGINS` 追加，多个用逗号分隔。

### 其他功能

- 🌐 **中英文切换**：侧栏「🌐 English / 中文」，选择会保存；首次启动跟随系统语言。
- 🔄 **检查更新**：点击窗口底部的版本号，有新版本时弹窗显示更新日志，并可前往 GitHub 下载页。**不会自动检查或下载**。
- 🪟 **Windows 后台运行**：关闭窗口后服务继续运行，可从托盘图标或开始菜单重新打开。点击「退出软件」或右键托盘「退出 Mcp-File-CMD」彻底退出。

---

## ⚙️ 工作原理

- 主进程通过 stdio 启动官方 **Filesystem MCP 2.4.2**，按工具需要的读 / 写权限路由到对应目录，并用 `--confine-roots` 限定范围。目录权限包含子目录，多条授权会累加。
- 命令规则：**黑名单优先，没匹配上白名单就拒绝**。AI 可用的工具：

| 工具 | 作用 |
| :-- | :-- |
| `list_command_rules` / `check_command_rule` | 查看名单、检查某条命令是否放行 |
| `run_command` / `read_command_result` | 在已授权的读写目录里运行白名单命令，长命令稍后查询结果 |
| `request_command_rule` / `request_directory_access` | 申请新规则或新目录，桌面逐条确认 |

- AI 申请默认**开启**（可在「命令MCP」关闭）。申请只授权 2 小时，退出软件即失效；勾选「始终保留此授权」才会永久保存，新增白名单需选择「永久加入白名单」。重复申请会合并，频繁申请会限流，应用自身配置目录和磁盘根目录不接受申请。
- 授权保存在 Electron 用户数据目录的 `local-grants.json`，界面语言保存在同目录的 `preferences.json`。

---

## 🧑‍💻 开发

需要 **Node.js 24+**（有 nvm 可先 `nvm use`）。

```sh
npm ci --registry=https://registry.npmjs.org
npm start                      # 编译并打开窗口
npm run typecheck              # 类型检查
node --test tests/*.test.cjs   # 单元测试（先 npm run build）
```

打包：`npm run dist:win` / `npm run dist:mac`（`-- --arm64 --x64` 同时出两个架构）/ `npm run dist:linux`，产物在 `release/`。

<details>
<summary><b>📤 发布新版本</b></summary>

<br>

以 `0.6.0` 为例，在 `main` 分支同步后：

```sh
npm version 0.6.0 --no-git-tag-version   # 同时更新 package.json 和 package-lock.json
# 编写 .github/release-notes/v0.6.0.md
npm ci && npm run typecheck && npm run build && node --test tests/*.test.cjs
git add -A && git commit -m "Release v0.6.0"
git tag -a v0.6.0 -m "Release v0.6.0"
git push origin main && git push origin v0.6.0
```

推送标签后，[GitHub Actions](https://github.com/kamike/Mcp-File-CMD/actions/workflows/release.yml) 会构建三个平台并跑 Windows 升级、卸载测试，全部通过后自动创建 Release，上传两个 `.dmg`、一个 `.exe` 和一个 `.deb`。

</details>

<details>
<summary><b>🔧 Windows 旧版卸载器校验失败</b></summary>

<br>

- **v0.1.0**：内置卸载器无法通过 NSIS 校验。结束旧版进程后，**直接运行新版安装包**即可，安装程序会识别并替换这个卸载器。
- **v0.2.0**：如卸载时报完整性错误，用 7-Zip 从官方同版本安装包中提取 `Uninstall Mcp-File-CMD.exe`，核对 SHA-256 后替换安装目录下的同名文件，再从 Windows 设置卸载。

| GitHub v0.2.0 文件 | SHA-256 |
| :-- | :-- |
| `mcp-file-cmd-0.2.0-win-x64.exe` | `572f2ecc43a98045145ec662ba3eefc08f232210f724b09079b339dd19017737` |
| 内置的 `Uninstall Mcp-File-CMD.exe` | `b049e21d27b9caec2c9096389eda8fdf38c9a5e85d5b5da0db1faf1c77d9062f` |

授权配置在用户数据目录，修复过程无需删除配置或改注册表。

</details>

---

📚 设计思路与演进路线见 [项目规划](a-doc/01-local-desktop-mcp.md) · 上游源码：[Filesystem MCP](https://github.com/modelcontextprotocol/servers/tree/e849e7cd19678b358ec1cd0465a74e122b6443c1/src/filesystem)（[npm 2.4.2](https://www.npmjs.com/package/@modelcontextprotocol/server-filesystem/v/2.4.2)）
