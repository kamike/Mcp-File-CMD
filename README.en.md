# Mcp-File-CMD

[中文](README.md) · English

Mcp-File-CMD is an Electron and TypeScript desktop assistant prototype designed to give browser-based chat apps access to local folders that users authorize. The desktop dashboard manages local folder permissions and command allow and deny lists. [Project plan in Chinese](a-doc/01-local-desktop-mcp.md)

## Quick start

Use Node.js 24 or later and npm. Run the following commands from the project root. If you use nvm, run `nvm install` and `nvm use` first to select the version in `.nvmrc`.

```sh
npm ci --registry=https://registry.npmjs.org
npm start
```

In the File MCP panel, choose one or more folders in the system picker. New directories start with read and write access. Each row has separate permission checkboxes. In the CMD panel, add a command pattern to the allow or deny list. Both lists support scrolling, bulk removal, and restoring saved grants on restart.

| Command | Purpose |
| --- | --- |
| `npm start` or `npm run dev` | Compile TypeScript and open the desktop window |
| `npm run typecheck` | Check TypeScript types |
| `npm run build` | Compile into `dist/` |

## Installers and releases

Download the Windows x64 `.exe`, the macOS Apple Silicon or Intel `.dmg`, or the Linux x64 `.deb` for Debian and Ubuntu from [GitHub Releases](https://github.com/kamike/Mcp-File-CMD/releases/latest).

The app version comes from `package.json`. Run `npm version <version> --no-git-tag-version` to update both `package.json` and `package-lock.json`.

- On macOS, run `npm run dist:mac` to build a `.dmg` for the current architecture. Run `npm run dist:mac -- --arm64 --x64` to build both Apple Silicon and Intel installers.
- On Windows or macOS, run `npm run dist:win` to build the Windows x64 `.exe` installer. The installers go into `release/`. Verify Windows installation and launch on Windows.
- On Linux x64, run `npm run dist:linux` to build the `.deb` installer in `release/`.

Save the release notes as `.github/release-notes/v<version>.md` and commit them, then create and push a tag matching the app version. GitHub Actions publishes the release once all four installers are ready.

```sh
git tag -a v0.2.0 -m "Release 0.2.0"
git push origin v0.2.0
```

These builds ship without Apple Developer ID signing, Apple notarization, or Windows Authenticode signing. The operating system may show a security prompt when users open the installer or app.

## Connect an MCP client

**LibreChat web (local HTTP)**. Launch the app and grant access to a folder. LibreChat automatically checks `http://localhost:17329/mcp`. You can also copy the URL from the desktop guide into Configure. Select MCP-File-CMD in the chat and approve the site in the desktop prompt on its first file call. Approval lasts until the app quits.

Desktop web origins: `https://chat.ai2save.com`, `http://localhost:3080`, `http://127.0.0.1:3080`, `http://localhost:3091`, `http://127.0.0.1:3091`. Set `LIBRECHAT_WEB_ORIGINS` to a comma-separated list of additional exact site origins for other deployments.

**Local clients (stdio)**. Open “连接指南” in the sidebar and choose Claude Desktop, Cursor, VS Code, or another local stdio client. Copy the generated configuration, merge the service entry into the client settings, and reconnect. Each client starts its own file service over stdio and uses the folder permissions saved by the dashboard. You can close the dashboard window.

## How the file service runs

The main process routes file operations to Filesystem MCP 2.4.2 stdio sessions confined to the roots with the required read, write, or combined permissions. Grants apply to descendants and overlap additively. Changes restart the service. It pauses when all permissions are off.

Electron stores grants in `local-grants.json` in its user data directory. Existing directory grants retain read-only access. Legacy command grants retain their original program, arguments, and working directory. New command patterns use space-separated tokens with an optional final `*` matching zero or more arguments. Deny rules take precedence and unmatched commands default to denied. Clients can read both lists with `list_command_rules` and check an invocation with `check_command_rule`. The desktop CMD panel can enable `request_command_rule` for web clients. This setting defaults to off. Each request displays its origin, list, pattern and reason for desktop approval. Web clients can use `run_command` in a granted read/write directory after reviewing the program and arguments on the desktop. Longer commands return a job ID for `read_command_result`. Commands run with the current OS user’s permissions. Click a granted folder’s icon, name or path to open it in the system file manager.

## Official Filesystem MCP source

`package-lock.json` pins the official `@modelcontextprotocol/server-filesystem@2.4.2` package. To browse the corresponding TypeScript source locally, download the commit tagged `v2.7.0` in the upstream repository. The files are in `src/filesystem/` inside the extracted archive. [Official source](https://github.com/modelcontextprotocol/servers/tree/e849e7cd19678b358ec1cd0465a74e122b6443c1/src/filesystem) · [npm package](https://www.npmjs.com/package/@modelcontextprotocol/server-filesystem/v/2.4.2)

```sh
mkdir -p .dev/upstream/servers-v2.7.0
curl -fL https://codeload.github.com/modelcontextprotocol/servers/tar.gz/e849e7cd19678b358ec1cd0465a74e122b6443c1 \
  -o .dev/upstream/servers-v2.7.0.tar.gz
tar -xzf .dev/upstream/servers-v2.7.0.tar.gz --strip-components 1 -C .dev/upstream/servers-v2.7.0
```
