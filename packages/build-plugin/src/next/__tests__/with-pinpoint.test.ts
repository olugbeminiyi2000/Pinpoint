import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildPaths } from "../../build/paths";
import { buildSwitch, settingsFrom } from "../settings";
import { appPrefix, turbopackRoot } from "../turbopack-root";
import { withPinpoint } from "../with-pinpoint";

let app: string;
let loader: string;
const before = process.env.PINPOINT_BUILD;
beforeEach(() => {
  app = fs.mkdtempSync(path.join(os.tmpdir(), "pp-next-"));
  fs.mkdirSync(path.join(app, "src/components"), { recursive: true });
  fs.writeFileSync(path.join(app, "src/page.tsx"), "export default () => <main />;");
  fs.writeFileSync(path.join(app, "src/components/card.tsx"), "export const Card = () => <div />;");
  // Tests, never part of the built app, are left out of the table (D-185).
  fs.mkdirSync(path.join(app, "src/__tests__"));
  fs.writeFileSync(path.join(app, "src/__tests__/page.tsx"), "export const Helper = () => <i />;");
  fs.writeFileSync(path.join(app, "src/components/card.test.tsx"), "export const T = () => <b />;");
  fs.writeFileSync(path.join(app, "src/components/card.spec.jsx"), "export const S = () => <b />;");
  loader = path.join(app, "loader.cjs");
  fs.writeFileSync(loader, "// plugin");
});
afterEach(() => {
  fs.rmSync(app, { recursive: true, force: true });
  if (before === undefined) delete process.env.PINPOINT_BUILD;
  else process.env.PINPOINT_BUILD = before;
});

// Rule conditions are matched from Turbopack's root; this app is its own root.
const config = { turbopack: { root: "." }, reactStrictMode: true };
// Next's other form, a function of the build's phase (the real app's, D-185).
const configOfPhase = (phase: string) => ({ ...config, env: { PHASE: phase } });

type Ruled = { env: Record<string, string>; reactStrictMode: boolean; turbopack: { rules: Record<string, { loaders: [{ loader: string }] }> } };

describe("withPinpoint", () => {
  it("changes nothing unless PINPOINT_BUILD is 1 or dev", () => {
    for (const value of [undefined, "", "0", "true", "yes"]) {
      if (value === undefined) delete process.env.PINPOINT_BUILD;
      else process.env.PINPOINT_BUILD = value;
      expect(withPinpoint(config, { project: "sample" }, app, loader)).toBe(config);
      expect(withPinpoint(configOfPhase, { project: "sample" }, app, loader)).toBe(configOfPhase);
    }
    expect(fs.existsSync(path.join(app, ".pinpoint"))).toBe(false);
  });

  it("adds a rule for .tsx and .jsx kept to the source folders, and writes the file-code table", () => {
    process.env.PINPOINT_BUILD = "1";
    const out = withPinpoint(config, { project: "sample", sharedFolders: ["src/components"] }, app, loader) as typeof config & { turbopack: { rules: Record<string, { condition: { all: [unknown, { path: RegExp }] }; loaders: [{ loader: string; options: object }] }> } };
    expect(out.reactStrictMode).toBe(true);
    const rule = out.turbopack.rules["*.tsx"]!;
    expect(out.turbopack.rules["*.jsx"]).toBe(rule);
    expect(rule.condition.all[1].path.test("src/page.tsx")).toBe(true);
    expect(rule.condition.all[1].path.test("other/page.tsx")).toBe(false);
    expect(rule.loaders[0].loader).toBe("@pinpointjs/build-plugin/loader");
    expect(rule.loaders[0].options).toEqual({
      root: app,
      mode: "build",
      sourceFolders: ["src"],
      sharedFolders: ["src/components"],
      plugin: expect.stringMatching(/^[0-9a-f]{64}$/),
      clashes: expect.stringMatching(/^[0-9a-f]{16}$/),
    });
    const saved = JSON.parse(fs.readFileSync(buildPaths(app).settings, "utf8")) as { distDir: string };
    expect(saved.distDir).toBe(".next");
    const table = JSON.parse(fs.readFileSync(buildPaths(app).fileCodes, "utf8")) as Record<string, string>;
    expect(Object.keys(table)).toEqual(["src/components/card.tsx", "src/page.tsx"]);
  });

  it("takes next.config as a function of the build's phase, given at once or later, and adds its rule to what it gives (D-185)", async () => {
    process.env.PINPOINT_BUILD = "1";
    const later = async (phase: string) => configOfPhase(phase);
    for (const made of [configOfPhase, later]) {
      const wrapped = withPinpoint(made, { project: "sample" }, app, loader) as unknown as (phase: string, context: object) => Ruled | Promise<Ruled>;
      expect(typeof wrapped).toBe("function");
      const out = await wrapped("phase-production-build", { defaultConfig: {} });
      // The app's own config, with the phase it was given, and Pinpoint's rule beside it.
      expect(out.env.PHASE).toBe("phase-production-build");
      expect(out.env.PINPOINT_BUILD_INFO).toContain('"project":"sample"');
      expect(out.reactStrictMode).toBe(true);
      expect(out.turbopack.rules["*.tsx"]!.loaders[0].loader).toBe("@pinpointjs/build-plugin/loader");
    }
    expect(fs.existsSync(buildPaths(app).fileCodes)).toBe(true);
  });

  it("tells the app's pages which build they are, for the loader to hand to each comment", () => {
    process.env.PINPOINT_BUILD = "dev";
    const out = withPinpoint(config, { project: "sample" }, app, loader) as typeof config & { env: Record<string, string> };
    // The test app is not in a git repository: no commit, so its lines may not match one.
    expect(JSON.parse(out.env.PINPOINT_BUILD_INFO!)).toEqual({ project: "sample", mode: "dev", environment: "local", commit: null, changed: true });
    process.env.PINPOINT_ENVIRONMENT = "staging";
    try {
      expect(() => withPinpoint(config, { project: "sample" }, app, loader)).toThrow("PINPOINT_ENVIRONMENT must be local, demo or production");
    } finally {
      delete process.env.PINPOINT_ENVIRONMENT;
    }
  });

  it("tells Turbopack's cache when the plugin changes, through the loader's options", () => {
    process.env.PINPOINT_BUILD = "1";
    type Out = { turbopack: { rules: Record<string, { loaders: [{ options: { plugin: string } }] }> } };
    const before = (withPinpoint(config, { project: "sample" }, app, loader) as unknown as Out).turbopack.rules["*.tsx"]!.loaders[0].options.plugin;
    const changed = path.join(app, "loader2.cjs");
    fs.writeFileSync(changed, "// plugin, changed");
    const after = (withPinpoint(config, { project: "sample" }, app, changed) as unknown as Out).turbopack.rules["*.tsx"]!.loaders[0].options.plugin;
    expect(after).not.toBe(before);
  });

  it("stops with a plain message when the plugin is not built", () => {
    process.env.PINPOINT_BUILD = "1";
    expect(() => withPinpoint(config, { project: "sample" }, app, path.join(app, "missing.cjs"))).toThrow(/not built/);
  });

  it("writes no table in dev mode, but the settings, so the command line finds the project (D-191)", () => {
    process.env.PINPOINT_BUILD = "dev";
    withPinpoint(config, { project: "sample", sharedFolders: ["src/components"] }, app, loader);
    expect(fs.existsSync(buildPaths(app).fileCodes)).toBe(false);
    expect(JSON.parse(fs.readFileSync(buildPaths(app).settings, "utf8"))).toEqual({ project: "sample", sourceFolders: ["src"], sharedFolders: ["src/components"], distDir: ".next" });
  });

  it("refuses a rule of the app's own for the same files", () => {
    process.env.PINPOINT_BUILD = "1";
    expect(() => withPinpoint({ turbopack: { root: ".", rules: { "*.tsx": {} } } }, { project: "sample" }, app, loader)).toThrow(/already has a Turbopack rule/);
  });
});

describe("the settings", () => {
  it("reads the switch", () => {
    expect(buildSwitch("1")).toBe("build");
    expect(buildSwitch("dev")).toBe("dev");
    expect(buildSwitch(undefined)).toBeNull();
  });

  it("refuses a shared folder outside the source folders, and a bad project name", () => {
    expect(() => settingsFrom({ project: "sample", sharedFolders: ["lib"] })).toThrow(/not inside a source folder/);
    expect(() => settingsFrom({ project: "My App" })).toThrow(/lowercase/);
    expect(settingsFrom({ project: "sample", sourceFolders: ["./src/"], sharedFolders: ["src\\lib"] })).toEqual({ project: "sample", sourceFolders: ["src"], sharedFolders: ["src/lib"] });
  });
});

describe("Turbopack's root", () => {
  it("is turbopack.root or outputFileTracingRoot when set", () => {
    expect(turbopackRoot({ turbopack: { root: ".." } }, app)).toBe(path.dirname(app));
    expect(turbopackRoot({ outputFileTracingRoot: app, turbopack: { root: ".." } }, app)).toBe(app);
  });

  it("is asked of Next itself otherwise: our monorepo's top folder for the sample app", () => {
    const sample = path.resolve(__dirname, "../../../../../apps/sample");
    expect(turbopackRoot({}, sample)).toBe(path.resolve(sample, "../.."));
  });

  it("gives the app's place in it", () => {
    expect(appPrefix(app, app)).toBe("");
    expect(appPrefix(path.dirname(app), app)).toBe(`${path.basename(app)}/`);
    expect(() => appPrefix(app, path.dirname(app))).toThrow(/outside Next's root/);
  });
});
