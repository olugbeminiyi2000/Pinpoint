import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bucketSetting, type PictureSetting } from "../pictures/open-pictures";
import { unknownSettings } from "./known-settings";

export type ServerConfig = {
  mode: "local" | "team";
  port: number;
  host: string;
  publicUrl: string;
  databaseUrl: string;
  pictureDir: string;
  pictures: PictureSetting | { refused: string };
  widgetDir: string;
  inboxDir: string;
  secret: Buffer;
  author: { email: string; name: string };
  sampleProject: boolean;
  agentsNeedClearing: boolean;
};

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

declare const __PACKED_COPY__: boolean | undefined;
export const PACKED = typeof __PACKED_COPY__ !== "undefined" && __PACKED_COPY__;
export const PACKED_DATA_DIR = "pinpoint-data";

export const DEFAULT_PORT = 3475;
export const AGENT_PERSON = { email: "agent@localhost", name: "Agent" };
export const DEFAULT_DATABASE_URL = "postgres://pinpoint:pinpoint@127.0.0.1:5434/pinpoint";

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
  const [portName, portValue] =
    env.PINPOINT_PORT !== undefined ? ["PINPOINT_PORT", env.PINPOINT_PORT] : mode === "team" && env.PORT !== undefined ? ["PORT", env.PORT] : ["", String(DEFAULT_PORT)];
  const port = Number(portValue);
  if (!/^\d+$/.test(portValue.trim()) || !Number.isInteger(port) || port <= 0 || port > 65535) throw new Error(`Pinpoint: ${portName} "${portValue}" is not a port.`);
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
    secret: env.PINPOINT_SECRET ? Buffer.from(env.PINPOINT_SECRET, "utf8") : crypto.randomBytes(32),
    author: {
      email: env.PINPOINT_AUTHOR_EMAIL ?? "reviewer@localhost",
      name: env.PINPOINT_AUTHOR_NAME ?? "Local reviewer",
    },
    sampleProject: sample === "on",
    agentsNeedClearing: clearing === "on",
  };
}
