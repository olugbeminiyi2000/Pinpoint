// Started by the agent (design.md 14.2), in the app's folder: talks to the agent over stdin and
// stdout, and to the Pinpoint server as the agent: with PINPOINT_KEY on a team server (M3 step 4),
// with the local header on a local one. Nothing but the protocol may be written to stdout, so
// problems go to stderr.
import path from "node:path";
import { parseArgs } from "node:util";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ApiClient, DEFAULT_SERVER } from "@pinpointjs/cli";
import { makeMcpServer } from "./tools";

export async function main(): Promise<void> {
  try {
    const { values } = parseArgs({
      args: process.argv.slice(2),
      options: { project: { type: "string" }, server: { type: "string" }, dir: { type: "string" } },
    });
    const client = new ApiClient({ server: values.server ?? process.env.PINPOINT_SERVER ?? DEFAULT_SERVER, asAgent: true, key: process.env.PINPOINT_KEY });
    const server = makeMcpServer({ codeDir: path.resolve(values.dir ?? process.cwd()), project: values.project ?? process.env.PINPOINT_PROJECT, client });
    await server.connect(new StdioServerTransport());
  } catch (error) {
    process.stderr.write(`Pinpoint's MCP server did not start: ${(error as Error).message}\n`);
    process.exitCode = 1;
  }
}
