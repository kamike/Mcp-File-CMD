# Mcp-File-CMD

中文 · [English](README.en.md)

Mcp-File-CMD 是一个基于 Electron 和 TypeScript 的本地桌面助手原型，目标是让浏览器中的聊天应用访问用户授权的本机目录。当前 Demo 启动官方 Filesystem MCP，在窗口中显示启动检查结果、子进程的 Node.js 版本以及通过 MCP 读取的样例内容。 [项目规划](a-doc/01-local-desktop-mcp.md)

## 快速开始

需要 Node.js 24 或更高版本和 npm。在项目根目录运行以下命令。有 nvm 时，可先用 `nvm install` 和 `nvm use` 加载 `.nvmrc` 指定的版本。

```sh
npm ci --registry=https://registry.npmjs.org
npm start
```

首次启动会下载当前平台的 Electron 运行时。窗口出现“启动检查通过”后，会显示 `demo-files/hello.txt` 的内容。当前 Demo 已在 Apple Silicon Mac 上验证。

| 命令 | 用途 |
| --- | --- |
| `npm start` 或 `npm run dev` | 编译 TypeScript 并打开桌面窗口 |
| `npm run typecheck` | 检查 TypeScript 类型 |
| `npm run build` | 编译到 `dist/` |

## 文件服务如何运行

Electron 主进程使用内置的 Node.js 运行时启动官方 Filesystem MCP 2.4.2，并通过 stdio 调用 `read_text_file`。服务使用 `--read-only` 和 `--confine-roots`，把访问范围限定在项目内的 `demo-files/`。窗口通过 preload 提供的接口获取启动检查结果。

- `src/` 包含 Electron 主进程、preload 和渲染层 TypeScript。
- `ui/` 包含桌面窗口的 HTML 和 CSS。
- `demo-files/` 是 Demo 授权给 MCP 的样例目录。

## 官方 Filesystem MCP 源码

`package-lock.json` 锁定了官方发布包 `@modelcontextprotocol/server-filesystem@2.4.2`。要本地阅读对应的 TypeScript 源码，可以下载上游 `v2.7.0` 的固定提交。文件位于解压后的 `src/filesystem/`。 [官方源码](https://github.com/modelcontextprotocol/servers/tree/e849e7cd19678b358ec1cd0465a74e122b6443c1/src/filesystem) · [npm 发布包](https://www.npmjs.com/package/@modelcontextprotocol/server-filesystem/v/2.4.2)

```sh
mkdir -p .dev/upstream/servers-v2.7.0
curl -fL https://codeload.github.com/modelcontextprotocol/servers/tar.gz/e849e7cd19678b358ec1cd0465a74e122b6443c1 \
  -o .dev/upstream/servers-v2.7.0.tar.gz
tar -xzf .dev/upstream/servers-v2.7.0.tar.gz --strip-components 1 -C .dev/upstream/servers-v2.7.0
```
