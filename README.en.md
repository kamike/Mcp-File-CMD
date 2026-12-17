<div align="center">

# Mcp-File-CMD

**Let browser-based AI chats safely use the local files and commands you authorize**

[![version](https://img.shields.io/github/v/release/kamike/Mcp-File-CMD?style=flat-square&label=version&color=blue)](https://github.com/kamike/Mcp-File-CMD/releases/latest)
[![node](https://img.shields.io/badge/Node.js-%E2%89%A524-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](.nvmrc)
[![electron](https://img.shields.io/badge/Electron-42-47848F?style=flat-square&logo=electron&logoColor=white)](package.json)
[![platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey?style=flat-square)](https://github.com/kamike/Mcp-File-CMD/releases/latest)

[中文](README.md) · **English**

</div>

---

## 🎯 What it is for

Web AI chats such as LibreChat run in the browser and **cannot reach your files or terminal**. Mcp-File-CMD is a small desktop app that runs an MCP service on your computer, and you decide what AI can access:

| Use case | Example |
| :-- | :-- |
| 📂 **Work with local files** | "Read `D:\project\spec.md` and write a summary table to `summary.md`" |
| 🛠️ **Run commands** | Allow only `git *` and `npm *`, and AI can read the commit log, install packages and run tests |
| 🔒 **Keep access tight** | Only chosen folders and allowed commands are available. Deny rules win, and anything unmatched is refused |
| 🙋 **Get asked first** | AI can request a folder or command. A desktop prompt shows who is asking and why, and **nothing changes until you allow it**. Access lasts 2 hours by default |
| 💻 **Use local clients too** | Claude Desktop, Cursor, VS Code and others connect over stdio and share the same grants |

> [!WARNING]
> Commands run **as your OS user**, and the working directory does **not** stop a program from reaching other paths. Only allow commands you trust.

## 🖼️ Screenshots

The screenshots show the Chinese interface; the app is also available in English.

| File MCP: folders with separate read / write access | Command MCP: allow list, deny list and AI requests |
| :-: | :-: |
| <img src="a-doc/images/%E7%95%8C%E9%9D%A2%E6%88%AA%E5%9B%BEfile.png" alt="File MCP panel" width="420"> | <img src="a-doc/images/%E7%95%8C%E9%9D%A2%E6%88%AA%E5%9B%BEcmd.png" alt="Command MCP panel" width="420"> |

---

## 🚀 Quick start

**1. Install** from [GitHub Releases](https://github.com/kamike/Mcp-File-CMD/releases/latest): Windows `.exe` (x64), macOS `.dmg` (Apple Silicon / Intel) or Linux `.deb` (x64).

> [!NOTE]
> The installers are not signed yet, so your system may show a security prompt the first time.

**2. Authorize**

- **File MCP** → "Add folder". You can pick several at once. New folders start with read and write access, adjustable per row.
- **Command MCP** → "Add rule", for example allow `git *` and deny `git push *`. A trailing `*` matches any arguments.

**3. Connect an AI client**: open "Connection guide" in the sidebar.

| Client | How to connect |
| :-- | :-- |
| 🌐 **LibreChat web** | The address is `http://localhost:17329/mcp`. **Check the site** in the connection guide, then select **MCP-File-CMD** in the chat. Unchecked sites cannot call tools |
| 💻 **Claude Desktop / Cursor / VS Code, etc.** | Copy the stdio configuration from the connection guide, merge it into the client and reconnect. You can then close the desktop window |

Web origins allowed by default: `https://chat.ai2save.com`, `http://localhost:3080`, `http://127.0.0.1:3080`, `http://localhost:3091`, `http://127.0.0.1:3091`. To add others, set the `LIBRECHAT_WEB_ORIGINS` environment variable at launch, separated by commas.

### Also included

- 🌐 **English and Chinese**: switch with "🌐 English / 中文" in the sidebar. Your choice is saved; the first launch follows the system language.
- 🔄 **Update check**: click the version number at the bottom of the window. If there is a new version, you see its release notes and a link to the GitHub download page. **Nothing is checked or downloaded automatically**.
- 🪟 **Runs in the background on Windows**: the service keeps running after you close the window. Reopen it from the tray icon or Start menu. To stop it, click "Quit app" or right-click the tray icon and choose "Quit Mcp-File-CMD".

---

## ⚙️ How it works

- The main process starts the official **Filesystem MCP 2.4.2** over stdio, routes each tool to the folders with the read / write access it needs, and confines it with `--confine-roots`. Access includes subfolders, and overlapping grants add up.
- Command rules: **deny rules win, and anything not on the allow list is refused**. Tools available to AI:

| Tool | Purpose |
| :-- | :-- |
| `list_command_rules` / `check_command_rule` | Show the lists, or check whether a command is allowed |
| `run_command` / `read_command_result` | Run an allowed command in a read/write folder, and fetch the result of longer ones later |
| `request_command_rule` / `request_directory_access` | Request a rule or folder, confirmed one by one on the desktop |

- AI requests are **on** by default and can be turned off in Command MCP. Approved access lasts 2 hours and ends when you quit the app, unless you check "Always keep this grant". New allow rules require "Add to allow list permanently". Repeated requests are merged and frequent ones are rate limited. The app's own configuration folders and drive roots cannot be requested.
- Grants are stored in `local-grants.json` in Electron's user data folder, and the interface language in `preferences.json` next to it.

---

## 🧑‍💻 Development

Requires **Node.js 24+** (with nvm, run `nvm use` first).

```sh
npm ci --registry=https://registry.npmjs.org
npm start                      # compile and open the window
npm run typecheck              # check types
node --test tests/*.test.cjs   # unit tests (run npm run build first)
```

Packaging: `npm run dist:win` / `npm run dist:mac` (add `-- --arm64 --x64` for both architectures) / `npm run dist:linux`. Installers go to `release/`.

<details>
<summary><b>📤 Publish a release</b></summary>

<br>

Using `0.6.0` as an example, on an up-to-date `main` branch:

```sh
npm version 0.6.0 --no-git-tag-version   # updates package.json and package-lock.json
# write .github/release-notes/v0.6.0.md
npm ci && npm run typecheck && npm run build && node --test tests/*.test.cjs
git add -A && git commit -m "Release v0.6.0"
git tag -a v0.6.0 -m "Release v0.6.0"
git push origin main && git push origin v0.6.0
```

Pushing the tag starts [GitHub Actions](https://github.com/kamike/Mcp-File-CMD/actions/workflows/release.yml), which builds all three platforms and tests upgrading and uninstalling on Windows. If everything passes, it creates the release with two `.dmg` files, one `.exe` and one `.deb`.

</details>

<details>
<summary><b>🔧 Uninstaller integrity errors in old Windows versions</b></summary>

<br>

- **v0.1.0**: the bundled uninstaller fails the NSIS integrity check. End the old app's processes, then **run the new installer directly**; it recognizes and replaces that uninstaller.
- **v0.2.0**: if uninstalling reports an integrity error, use 7-Zip to extract `Uninstall Mcp-File-CMD.exe` from the official v0.2.0 installer. Verify its SHA-256, replace the file of the same name in the install folder, then uninstall from Windows Settings.

| GitHub v0.2.0 file | SHA-256 |
| :-- | :-- |
| `mcp-file-cmd-0.2.0-win-x64.exe` | `572f2ecc43a98045145ec662ba3eefc08f232210f724b09079b339dd19017737` |
| Bundled `Uninstall Mcp-File-CMD.exe` | `b049e21d27b9caec2c9096389eda8fdf38c9a5e85d5b5da0db1faf1c77d9062f` |

Grants live in the user data folder, so there is no need to delete settings or edit the registry.

</details>

---

📚 Design and roadmap: [project plan (Chinese)](a-doc/01-local-desktop-mcp.md) · Upstream source: [Filesystem MCP](https://github.com/modelcontextprotocol/servers/tree/e849e7cd19678b358ec1cd0465a74e122b6443c1/src/filesystem) ([npm 2.4.2](https://www.npmjs.com/package/@modelcontextprotocol/server-filesystem/v/2.4.2))
