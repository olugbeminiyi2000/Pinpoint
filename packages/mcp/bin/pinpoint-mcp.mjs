#!/usr/bin/env node
// `pinpoint-mcp`: the MCP server an agent starts (design.md 14.2). Written in TypeScript and run
// through tsx, like the CLI.
import { register } from "tsx/esm/api";

register();
const { main } = await import("../src/main.ts");
await main();
