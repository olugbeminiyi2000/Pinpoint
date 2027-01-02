import { spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = process.env.PINPOINT_ACCOUNTS_FILE ? path.resolve(process.env.PINPOINT_ACCOUNTS_FILE) : path.join(root, ".env.accounts");

const ACCOUNTS = {
  neon: {
    name: "Neon (PostgreSQL)",
    needs: ["NEON_DATABASE_URL"],
    howTo: "docs/accounts/neon.md",
    settings(lines) {
      const url = new URL(lines.NEON_DATABASE_URL);
      if (!/^postgres(ql)?:$/.test(url.protocol)) return { refused: "NEON_DATABASE_URL should start with postgresql:// (copy it from Neon's Connect window)." };
      if (url.hostname.includes("-pooler")) return { refused: 'NEON_DATABASE_URL is Neon\'s pooled address (its host has "-pooler"). In Neon\'s Connect window turn "Connection pooling" off and copy the address again.' };
      url.searchParams.delete("channel_binding");
      if (!url.searchParams.has("sslmode")) url.searchParams.set("sslmode", "require");
      return { where: url.host, env: { PINPOINT_TEST_STORE: "postgres", PINPOINT_TEST_DATABASE_URL: url.toString() } };
    },
  },
  tidb: {
    name: "TiDB Cloud Starter",
    needs: ["TIDB_DATABASE_URL"],
    howTo: "docs/accounts/tidb.md",
    settings(lines) {
      const url = new URL(lines.TIDB_DATABASE_URL);
      if (url.protocol !== "mysql:") return { refused: "TIDB_DATABASE_URL should start with mysql:// (docs/accounts/tidb.md shows how to put it together from TiDB Cloud's Connect window)." };
      for (const other of ["sslaccept", "sslmode", "ssl_verify_cert", "ssl_verify_identity", "ssl-mode", "tls"]) url.searchParams.delete(other);
      if (!url.searchParams.has("ssl")) url.searchParams.set("ssl", JSON.stringify({ minVersion: "TLSv1.2", rejectUnauthorized: true }));
      if (url.pathname === "" || url.pathname === "/") url.pathname = "/test";
      return { where: url.host, env: { PINPOINT_TEST_STORE: "tidb", PINPOINT_TEST_TIDB_URL: url.toString() } };
    },
  },
  atlas: {
    name: "MongoDB Atlas",
    needs: ["ATLAS_DATABASE_URL"],
    howTo: "docs/accounts/atlas.md",
    settings(lines) {
      const url = new URL(lines.ATLAS_DATABASE_URL);
      if (!/^mongodb(\+srv)?:$/.test(url.protocol)) return { refused: "ATLAS_DATABASE_URL should start with mongodb+srv:// (copy it from Atlas's Connect window, Drivers)." };
      url.pathname = "/";
      return { where: url.host, env: { PINPOINT_TEST_STORE: "mongodb", PINPOINT_TEST_MONGO_URL: url.toString() } };
    },
    async before() {
      if (await reachable("127.0.0.1", 27019)) return null;
      return 'the local MongoDB is not running, and two tests need it (they check that Pinpoint refuses a single server, which Atlas never runs). Start it with "npm run db:mongo:up", then run this again.';
    },
  },
  "neon-storage": {
    name: "Neon Object Storage (pictures)",
    needs: ["NEON_STORAGE_ENDPOINT", "NEON_STORAGE_REGION", "NEON_STORAGE_KEY_ID", "NEON_STORAGE_SECRET"],
    howTo: "docs/accounts/neon-storage.md",
    settings(lines) {
      const url = new URL(lines.NEON_STORAGE_ENDPOINT);
      if (url.protocol !== "https:") return { refused: "NEON_STORAGE_ENDPOINT should start with https:// (copy it from Neon's Object storage page)." };
      const bucket = lines.NEON_STORAGE_BUCKET || "pinpoint-test";
      return {
        where: `${url.host}, bucket "${bucket}"`,
        env: {
          PINPOINT_TEST_PICTURES: "s3",
          PINPOINT_TEST_BUCKET: bucket,
          PINPOINT_TEST_S3_URL: url.origin,
          PINPOINT_TEST_S3_REGION: lines.NEON_STORAGE_REGION,
          PINPOINT_TEST_S3_KEY: lines.NEON_STORAGE_KEY_ID,
          PINPOINT_TEST_S3_SECRET: lines.NEON_STORAGE_SECRET,
        },
      };
    },
    async before() {
      if (await reachable("127.0.0.1", 5434)) return null;
      return 'the local PostgreSQL is not running, and the comments are kept there in this round (only the pictures go to Neon). Start it with "npm run db:up", then run this again.';
    },
  },
};

function reachable(host, port) {
  return new Promise((done) => {
    const socket = net.connect({ host, port, timeout: 2000 });
    const end = (answer) => {
      socket.destroy();
      done(answer);
    };
    socket.once("connect", () => end(true));
    socket.once("timeout", () => end(false));
    socket.once("error", () => end(false));
  });
}

function readAccounts() {
  if (!fs.existsSync(file)) return {};
  const lines = {};
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const at = line.indexOf("=");
    if (at < 1) continue;
    lines[line.slice(0, at).trim()] = line.slice(at + 1).trim().replace(/^(["'])(.*)\1$/, "$2");
  }
  return lines;
}

const [service, ...rest] = process.argv.slice(2);
const account = ACCOUNTS[service];
if (!account) {
  process.stderr.write(`Name a service to test: npm run test:account <service>. Services: ${Object.keys(ACCOUNTS).join(", ")}.\n`);
  process.exit(2);
}
const lines = readAccounts();
const missing = account.needs.filter((name) => !lines[name]);
if (missing.length > 0) {
  process.stderr.write(`${account.name}: .env.accounts has no ${missing.join(" or ")}. ${account.howTo} says how to make the free account and add the line (the file is in ${root} and is never committed).\n`);
  process.exit(2);
}
let made;
try {
  made = account.settings(lines);
} catch {
  made = { refused: `${account.needs.join(", ")} in .env.accounts could not be read as an address. Copy it again from ${account.name}.` };
}
if (made.refused) {
  process.stderr.write(`${account.name}: ${made.refused}\n`);
  process.exit(2);
}
const notReady = account.before ? await account.before() : null;
if (notReady) {
  process.stderr.write(`${account.name}: ${notReady}\n`);
  process.exit(2);
}

process.stdout.write(`\nThe store suite on ${account.name}, at ${made.where} (two files at a time, longer limits)\n\n`);
const filters = rest.length > 0 ? rest : ["packages/server", "packages/cli", "packages/mcp"];
const run = spawnSync("npx", ["vitest", "run", ...filters], {
  cwd: root,
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, ...made.env, PINPOINT_TEST_REMOTE: "1" },
});
process.stdout.write(run.status === 0 ? `\nThe store suite passed on ${account.name}.\n` : `\nThe store suite failed on ${account.name}.\n`);
process.exitCode = run.status === 0 ? 0 : 1;
