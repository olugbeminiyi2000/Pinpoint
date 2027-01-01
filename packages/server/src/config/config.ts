// The server's settings, read once from the environment at start.
//
// Two modes (PINPOINT_MODE). `local`, the default (design.md 15): no sign-in, so the server listens
// on this machine only (127.0.0.1), nothing on the network can reach it, and every comment is made
// by one configured person, the author. `team` (M3): people sign in, and the server may listen
// where PINPOINT_HOST says (0.0.0.0 in the Docker image, step 16).
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bucketSetting, type PictureSetting } from "../pictures/open-pictures";
import { unknownSettings } from "./known-settings";

export type ServerConfig = {
  mode: "local" | "team";
  port: number;
  host: string;
  publicUrl: string; // how browsers reach this server, for upload and picture addresses
  databaseUrl: string; // which database, from the start of its address (store/open-store.ts, D-134)
  pictureDir: string;
  // Where pictures are kept: the folder above, or a bucket (PINPOINT_PICTURE_BUCKET, D-137); a setting it cannot read is refused at start.
  pictures: PictureSetting | { refused: string };
  widgetDir: string; // the built widget and its fonts (packages/widget/dist)
  inboxDir: string; // the built inbox app (packages/inbox/dist, D-093)
  secret: Buffer; // signs short-lived upload and picture addresses
  author: { email: string; name: string };
  // Whether the sample app's project is made at start (PINPOINT_SAMPLE_PROJECT): yes when run from
  // the source, beside the sample app; the Docker image turns it off, as a team's server starts empty.
  sampleProject: boolean;
  // Agents read and work on a comment only once a developer has cleared it (D-220,
  // PINPOINT_AGENTS_NEED_CLEARING): on by default; a team that trusts every reviewer may turn it off.
  agentsNeedClearing: boolean;
};

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

// The copy installed from npm (tools/pack-for-host.mjs --release, D-206) is one bundle, and its
// bundler sets __PACKED_COPY__ to true; run from the source, the name is not there at all. Such a
// copy has the built widget and inbox inside its own package, and keeps its data where it is
// started, as node_modules is replaced on every install.
declare const __PACKED_COPY__: boolean | undefined;
export const PACKED = typeof __PACKED_COPY__ !== "undefined" && __PACKED_COPY__;
// Where an installed copy keeps its database file and pictures: a folder in the one it starts in.
export const PACKED_DATA_DIR = "pinpoint-data";

export const DEFAULT_PORT = 3475;
// Who an agent's actions are recorded under until agents have keys (M3, D-079).
export const AGENT_PERSON = { email: "agent@localhost", name: "Agent" };
export const DEFAULT_DATABASE_URL = "postgres://pinpoint:pinpoint@127.0.0.1:5434/pinpoint";

/** The installed copy's defaults where the source's would point inside node_modules, or at the repo's own database. */
function defaultsFor(packed: boolean, cwd: string) {
  if (!packed)
    return {
      databaseUrl: DEFAULT_DATABASE_URL,
      pictureDir: path.join(packageDir, ".data", "pictures"),
      widgetDir: path.join(packageDir, "..", "widget", "dist"),
      inboxDir: path.join(packageDir, "..", "inbox", "dist"),
      sample: "on",
    };
  const data = path.resolve(cwd, PACKED_DATA_DIR);
  return {
    databaseUrl: `sqlite:${path.join(data, "pinpoint.db")}`,
    pictureDir: path.join(data, "pictures"),
    widgetDir: path.join(packageDir, "widget"),
    inboxDir: path.join(packageDir, "inbox"),
    // There is no sample app beside an installed copy.
    sample: "off",
  };
}

export function configFrom(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  { packed = PACKED, cwd = process.cwd() }: { packed?: boolean; cwd?: string } = {},
): ServerConfig {
  const defaults = defaultsFor(packed, cwd);
  const unknown = unknownSettings(env, platform);
  if (unknown) throw new Error(unknown);
  const mode = env.PINPOINT_MODE ?? "local";
  if (mode !== "local" && mode !== "team") throw new Error(`Pinpoint: PINPOINT_MODE "${mode}" is not "local" or "team".`);
  // Hosting services that choose the port pass it as PORT (D-143). Read only in team mode: on a
  // developer's computer PORT is often another app's (3000 for Next.js), and local mode stays on 3475.
  const [portName, portValue] =
    env.PINPOINT_PORT !== undefined ? ["PINPOINT_PORT", env.PINPOINT_PORT] : mode === "team" && env.PORT !== undefined ? ["PORT", env.PORT] : ["", String(DEFAULT_PORT)];
  const port = Number(portValue);
  if (!/^\d+$/.test(portValue.trim()) || !Number.isInteger(port) || port <= 0 || port > 65535) throw new Error(`Pinpoint: ${portName} "${portValue}" is not a port.`);
  // Local mode never listens beyond this machine, whatever PINPOINT_HOST says: it has no sign-in.
  const host = mode === "team" ? env.PINPOINT_HOST ?? "127.0.0.1" : "127.0.0.1";
  const pictureDir = path.resolve(env.PINPOINT_PICTURE_DIR ?? defaults.pictureDir);
  const sample = env.PINPOINT_SAMPLE_PROJECT ?? defaults.sample;
  if (sample !== "on" && sample !== "off") throw new Error(`Pinpoint: PINPOINT_SAMPLE_PROJECT "${sample}" is not "on" or "off".`);
  const clearing = env.PINPOINT_AGENTS_NEED_CLEARING ?? "on";
  if (clearing !== "on" && clearing !== "off") throw new Error(`Pinpoint: PINPOINT_AGENTS_NEED_CLEARING "${clearing}" is not "on" or "off".`);
  return {
    mode,
    port,
    host,
    publicUrl: (env.PINPOINT_PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/+$/, ""),
    databaseUrl: env.PINPOINT_DATABASE_URL ?? defaults.databaseUrl,
    pictureDir,
    pictures: bucketSetting(env) ?? { kind: "folder", dir: pictureDir },
    widgetDir: path.resolve(env.PINPOINT_WIDGET_DIR ?? defaults.widgetDir),
    inboxDir: path.resolve(env.PINPOINT_INBOX_DIR ?? defaults.inboxDir),
    // A fresh secret each start is enough in M1: the addresses it signs last 10 minutes.
    secret: env.PINPOINT_SECRET ? Buffer.from(env.PINPOINT_SECRET, "utf8") : crypto.randomBytes(32),
    author: {
      email: env.PINPOINT_AUTHOR_EMAIL ?? "reviewer@localhost",
      name: env.PINPOINT_AUTHOR_NAME ?? "Local reviewer",
    },
    sampleProject: sample === "on",
    agentsNeedClearing: clearing === "on",
  };
}
