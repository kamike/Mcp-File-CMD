# Mcp-File-CMD

中文 · [English](README.en.md)

Mcp-File-CMD 是一个基于 Electron 和 TypeScript 的本地桌面助手原型，目标是让浏览器中的聊天应用访问用户授权的本机目录。桌面首页可管理文件目录和 CMD 固定命令的本机授权。 [项目规划](a-doc/01-local-desktop-mcp.md)

## 快速开始

需要 Node.js 24 或更高版本和 npm。在项目根目录运行以下命令。有 nvm 时，可先用 `nvm install` 和 `nvm use` 加载 `.nvmrc` 指定的版本。

```sh
npm ci --registry=https://registry.npmjs.org
npm start
```

首次打开时，在「文件 MCP」点击「授权目录」，可在系统选择框中选择一个或多个目录。切换到「CMD 命令 MCP」，点击「授权命令」，选定工作目录后勾选所需的预设。两份列表均可滚动、全选和批量移除，重启后恢复授权。

| 命令 | 用途 |
| --- | --- |
| `npm start` 或 `npm run dev` | 编译 TypeScript 并打开桌面窗口 |
| `npm run typecheck` | 检查 TypeScript 类型 |
| `npm run build` | 编译到 `dist/` |

## 文件服务如何运行

Electron 主进程用内置 Node.js 和 stdio 启动官方 Filesystem MCP 2.4.2，并通过 `--read-only` 和 `--confine-roots` 限制服务访问范围。更新目录时先关闭旧服务，再按新的授权启动。移除最后一个目录后服务暂停。

主进程在 Electron 的用户数据目录保存 `local-grants.json`。CMD 面板根据本机可用程序提供预设，按程序的绝对路径、固定参数和工作目录保存规则。此阶段交付命令授权管理，命令执行与聊天配对属于后续阶段。

## 官方 Filesystem MCP 源码

`package-lock.json` 锁定了官方发布包 `@modelcontextprotocol/server-filesystem@2.4.2`。要本地阅读对应的 TypeScript 源码，可以下载上游 `v2.7.0` 的固定提交。文件位于解压后的 `src/filesystem/`。 [官方源码](https://github.com/modelcontextprotocol/servers/tree/e849e7cd19678b358ec1cd0465a74e122b6443c1/src/filesystem) · [npm 发布包](https://www.npmjs.com/package/@modelcontextprotocol/server-filesystem/v/2.4.2)

```sh
mkdir -p .dev/upstream/servers-v2.7.0
curl -fL https://codeload.github.com/modelcontextprotocol/servers/tar.gz/e849e7cd19678b358ec1cd0465a74e122b6443c1 \
  -o .dev/upstream/servers-v2.7.0.tar.gz
tar -xzf .dev/upstream/servers-v2.7.0.tar.gz --strip-components 1 -C .dev/upstream/servers-v2.7.0
```
