#!/usr/bin/env node
// The `pinpoint` command. The CLI is written in TypeScript and run through tsx, like the server.
import { register } from "tsx/esm/api";

register();
const { main } = await import("../src/main.ts");
await main();
