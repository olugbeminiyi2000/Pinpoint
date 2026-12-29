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
};

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export const DEFAULT_PORT = 3475;
// Who an agent's actions are recorded under until agents have keys (M3, D-079).
export const AGENT_PERSON = { email: "agent@localhost", name: "Agent" };
export const DEFAULT_DATABASE_URL = "postgres://pinpoint:pinpoint@127.0.0.1:5434/pinpoint";

export function configFrom(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): ServerConfig {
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
  const pictureDir = path.resolve(env.PINPOINT_PICTURE_DIR ?? path.join(packageDir, ".data", "pictures"));
  const sample = env.PINPOINT_SAMPLE_PROJECT ?? "on";
  if (sample !== "on" && sample !== "off") throw new Error(`Pinpoint: PINPOINT_SAMPLE_PROJECT "${sample}" is not "on" or "off".`);
  return {
    mode,
    port,
    host,
    publicUrl: (env.PINPOINT_PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/+$/, ""),
    databaseUrl: env.PINPOINT_DATABASE_URL ?? DEFAULT_DATABASE_URL,
    pictureDir,
    pictures: bucketSetting(env) ?? { kind: "folder", dir: pictureDir },
    widgetDir: path.resolve(env.PINPOINT_WIDGET_DIR ?? path.join(packageDir, "..", "widget", "dist")),
    inboxDir: path.resolve(env.PINPOINT_INBOX_DIR ?? path.join(packageDir, "..", "inbox", "dist")),
    // A fresh secret each start is enough in M1: the addresses it signs last 10 minutes.
    secret: env.PINPOINT_SECRET ? Buffer.from(env.PINPOINT_SECRET, "utf8") : crypto.randomBytes(32),
    author: {
      email: env.PINPOINT_AUTHOR_EMAIL ?? "reviewer@localhost",
      name: env.PINPOINT_AUTHOR_NAME ?? "Local reviewer",
    },
    sampleProject: sample === "on",
  };
}
