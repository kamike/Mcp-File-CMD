import { isAbsolute } from "node:path";
import { Server } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { Filesystem } from "./filesystem";
import { callCommandTool, commandTools, type CommandContext } from "./command-tools";
import { readGrants } from "./grants";

const configFile = process.argv[2];
if (!configFile || !isAbsolute(configFile)) throw new Error("请使用「连接指南」中的完整配置启动服务。");
const version: string = require("../package.json").version;

serveStdio(() => {
  const server = new Server({ name: "mcp-file-cmd", version }, { capabilities: { tools: {} } });
  const filesystem = new Filesystem();
  let previous: string | undefined;
  let queue = Promise.resolve();

  // Re-read grants before each request, including requests queued during a permission change.
  function withGrants<T>(action: (context: CommandContext) => Promise<T>) {
    const result = queue.then(async () => {
      const grants = await readGrants(configFile);
      const { directories } = grants;
      const current = JSON.stringify(directories);
      if (current !== previous || filesystem.status.state === "error") {
        await filesystem.stop();
        await filesystem.start(directories, version);
        previous = current;
      }
      return action({ grants });
    });
    queue = result.then(() => {}, () => {});
    return result;
  }

  server.setRequestHandler("tools/list", () => withGrants(async ctx => ({ tools: [...await filesystem.listTools(), ...commandTools(ctx)] })));
  server.setRequestHandler("tools/call", async ({ params }) => {
    try {
      return await withGrants(async ctx => callCommandTool(params.name, params.arguments ?? {}, ctx) ?? filesystem.callTool(params.name, params.arguments ?? {}));
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] };
    }
  });
  server.onclose = () => { void queue.then(() => filesystem.stop()).catch(console.error); };
  return server;
}, { onerror: console.error });
