import fs from "node:fs";
import path from "node:path";
import { BUILD_INFO_ENV, buildInfoSchema, environmentNameSchema, type BuildInfo } from "@pinpointjs/shared";
import { gitCommit } from "../build/git-commit";
import { buildPaths } from "../build/paths";
import { pluginFingerprint } from "../cache/stamp-with-cache";
import { writeFileAtomic } from "../fs/write-atomic";
import { clashPrint } from "../ids/clash-print";
import { makeFileCodeTable } from "../ids/file-code-table";
import { listSourceFiles } from "../ids/list-source-files";
import type { LoaderOptions } from "../loader/loader-options";
import { buildSwitch, settingsFrom, type PinpointOptions, type PinpointSettings } from "./settings";
import { sourceCondition } from "./source-condition";
import { appPrefix, turbopackRoot } from "./turbopack-root";

export type { PinpointOptions } from "./settings";

// The one call a host app adds to next.config (design.md 4.7):
//   export default withPinpoint(nextConfig, { project: "sample", sharedFolders: ["src/components"] });
// It changes nothing unless PINPOINT_BUILD is "1" or "dev" (the pinpoint-build command sets it).
// Then it adds a Turbopack rule that runs the loader on the source folders' .tsx and .jsx files.

type TurbopackRules = Record<string, unknown>;
type WithTurbopack = { distDir?: string; env?: Record<string, string | undefined>; turbopack?: { rules?: TurbopackRules } & Record<string, unknown> };

// What the join after the build needs from here: the settings, and where Next writes the build.
export type SavedSettings = PinpointSettings & { distDir: string };

export const LOADER = "@pinpointjs/build-plugin/loader";

// The bundled loader beside this file (dist/loader.cjs); tests give their own.
const BUNDLED_LOADER = path.join(__dirname, "loader.cjs");

// The build's own facts, written into the app as process.env.PINPOINT_BUILD_INFO so the loader can
// hand them to each comment (design.md 15). Only a review build gets it: an ordinary build is
// returned untouched above. PINPOINT_ENVIRONMENT names where the build runs ("local" if unset).
export function buildInfoFor(project: string, mode: "build" | "dev", root: string, env: NodeJS.ProcessEnv = process.env): BuildInfo {
  const environment = environmentNameSchema.safeParse(env.PINPOINT_ENVIRONMENT ?? "local");
  if (!environment.success) throw new Error(`Pinpoint: PINPOINT_ENVIRONMENT must be local, demo or production, not "${env.PINPOINT_ENVIRONMENT}".`);
  const { commit, changed } = gitCommit(root);
  return buildInfoSchema.parse({ project, mode, environment: environment.data, commit, changed });
}

// next.config may also export a function of the build's phase that gives the config, at once or
// later (Next's own form; the real app uses it, D-185). Then Pinpoint gives a function too: it calls the
// app's, and adds its rule to the config that comes back.
type ConfigFunction = (...args: unknown[]) => object | Promise<object>;

export function withPinpoint<T extends object>(nextConfig: T, options: PinpointOptions, root: string = process.cwd(), loaderFile = BUNDLED_LOADER): T {
  const mode = buildSwitch();
  if (mode === null) return nextConfig;
  if (typeof nextConfig === "function") {
    const made = nextConfig as ConfigFunction;
    const wrapped = (...args: unknown[]) => {
      const config = made(...args);
      return config instanceof Promise ? config.then((c) => withRule(c, mode, options, root, loaderFile)) : withRule(config, mode, options, root, loaderFile);
    };
    return wrapped as unknown as T;
  }
  return withRule(nextConfig, mode, options, root, loaderFile);
}

function withRule<T extends object>(nextConfig: T, mode: "build" | "dev", options: PinpointOptions, root: string, loaderFile: string): T {
  const settings = settingsFrom(options);
  if (!fs.existsSync(loaderFile)) throw new Error("Pinpoint: the build plugin is not built. Run npm run build in packages/build-plugin.");
  const config = nextConfig as T & WithTurbopack;
  // Checks every folder; a wrong one stops the build with a plain message (D-013).
  const prefix = appPrefix(turbopackRoot(nextConfig as never, root), root);
  const condition = sourceCondition(settings.sourceFolders, root, prefix);
  let clashes = "";
  // Next may load its config more than once in one build. Every write is whole and gives the same
  // text, because the table depends only on the list of files (design.md 4.3). The settings are
  // written in dev mode too, so the command line finds the project in an app only ever started
  // with `pinpoint-build --dev` (D-191).
  const paths = buildPaths(root);
  const saved: SavedSettings = { ...settings, distDir: config.distDir ?? ".next" };
  writeFileAtomic(paths.settings, JSON.stringify(saved, null, 2));
  if (mode === "build") {
    const table = makeFileCodeTable(listSourceFiles(root, settings.sourceFolders));
    writeFileAtomic(paths.fileCodes, JSON.stringify(table, null, 2));
    clashes = clashPrint(table);
  }
  const loaderOptions: LoaderOptions = {
    root,
    mode,
    sourceFolders: settings.sourceFolders,
    sharedFolders: settings.sharedFolders,
    plugin: pluginFingerprint(loaderFile),
    clashes,
  };
  const rule = { condition, loaders: [{ loader: LOADER, options: loaderOptions }] };
  const rules = config.turbopack?.rules ?? {};
  for (const name of ["*.tsx", "*.jsx"]) {
    if (name in rules) throw new Error(`Pinpoint: next.config already has a Turbopack rule for "${name}"; Pinpoint cannot add its own beside it yet.`);
  }
  // Named by file type, kept to the source folders by the condition: a folder glob in the name
  // matched no file on Windows. No `as`: the loader returns the same kind of file (design.md 4.7).
  const info = buildInfoFor(settings.project, mode, root);
  return {
    ...config,
    env: { ...config.env, [BUILD_INFO_ENV]: JSON.stringify(info) },
    turbopack: { ...config.turbopack, rules: { ...rules, "*.tsx": rule, "*.jsx": rule } },
  };
}
