# Mcp-File-CMD

[中文](README.md) · English

Mcp-File-CMD is an Electron and TypeScript desktop assistant prototype designed to give browser-based chat apps access to local folders that users authorize. The current demo starts the official Filesystem MCP server and displays the startup check, the child process's Node.js version, and the contents of a sample file read through MCP. [Project plan in Chinese](a-doc/01-local-desktop-mcp.md)

## Quick start

Use Node.js 24 or later and npm. Run the following commands from the project root. If you use nvm, run `nvm install` and `nvm use` first to select the version in `.nvmrc`.

```sh
npm ci --registry=https://registry.npmjs.org
npm start
```

The first launch downloads the Electron runtime for your platform. A successful startup check displays the contents of `demo-files/hello.txt`. The demo has been verified on an Apple Silicon Mac.

| Command | Purpose |
| --- | --- |
| `npm start` or `npm run dev` | Compile TypeScript and open the desktop window |
| `npm run typecheck` | Check TypeScript types |
| `npm run build` | Compile into `dist/` |

## How the file service runs

The Electron main process uses Electron's bundled Node.js runtime to start the official Filesystem MCP server 2.4.2 and calls `read_text_file` over stdio. The server runs with `--read-only` and `--confine-roots` and can access the project's `demo-files/` directory. The window gets the startup check result through an API exposed by the preload script.

- `src/` contains TypeScript for the main process, preload script, and renderer.
- `ui/` contains the desktop window's HTML and CSS.
- `demo-files/` contains the sample files authorized for MCP access.

## Official Filesystem MCP source

`package-lock.json` pins the official `@modelcontextprotocol/server-filesystem@2.4.2` package. To browse the corresponding TypeScript source locally, download the commit tagged `v2.7.0` in the upstream repository. The files are in `src/filesystem/` inside the extracted archive. [Official source](https://github.com/modelcontextprotocol/servers/tree/e849e7cd19678b358ec1cd0465a74e122b6443c1/src/filesystem) · [npm package](https://www.npmjs.com/package/@modelcontextprotocol/server-filesystem/v/2.4.2)

```sh
mkdir -p .dev/upstream/servers-v2.7.0
curl -fL https://codeload.github.com/modelcontextprotocol/servers/tar.gz/e849e7cd19678b358ec1cd0465a74e122b6443c1 \
  -o .dev/upstream/servers-v2.7.0.tar.gz
tar -xzf .dev/upstream/servers-v2.7.0.tar.gz --strip-components 1 -C .dev/upstream/servers-v2.7.0
```
