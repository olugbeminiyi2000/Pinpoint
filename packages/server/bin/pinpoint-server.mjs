#!/usr/bin/env node
// `pinpoint-server`: starts the Pinpoint server, or runs one of its commands on the server machine
// (design.md 11.6). Written in TypeScript and run through tsx, like the CLI.
import { register } from "tsx/esm/api";

register();
await import("../src/main.ts");
