// `npm run test:stores` (M3 step 10, D-124): runs the store suite, the server's, the command line's
// and the MCP server's tests, once for every store kind the tests know, one after another (8 GB of
// memory: never two at once). Names each store as it starts and which failed at the end. Extra
// arguments go to vitest, such as a file to run.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "packages/server/src/__tests__/store-under-test.ts"), "utf8");
const listed = /STORE_KINDS = \[([^\]]*)\]/.exec(source);
if (!listed) throw new Error("STORE_KINDS was not found in store-under-test.ts.");
const kinds = [...listed[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const only = process.env.PINPOINT_TEST_STORE;

const failed = [];
for (const kind of only ? [only] : kinds) {
  process.stdout.write(`\nThe store suite on ${kind}\n\n`);
  const run = spawnSync("npx", ["vitest", "run", "packages/server", "packages/cli", "packages/mcp", ...process.argv.slice(2)], {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: { ...process.env, PINPOINT_TEST_STORE: kind },
  });
  if (run.status !== 0) failed.push(kind);
}
process.stdout.write(failed.length === 0 ? `\nThe store suite passed on: ${(only ? [only] : kinds).join(", ")}.\n` : `\nThe store suite failed on: ${failed.join(", ")}.\n`);
process.exitCode = failed.length === 0 ? 0 : 1;
