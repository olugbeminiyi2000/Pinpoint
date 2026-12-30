// The server's settings that decide what it does at start (config.ts).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { configFrom, DEFAULT_DATABASE_URL, PACKED } from "../config";
import { editDistance, OTHER_PINPOINT_NAMES, SERVER_SETTINGS } from "../known-settings";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");

describe("the sample app's project (PINPOINT_SAMPLE_PROJECT, D-140)", () => {
  it("is made at start when run from the source, as the sample app needs it", () => {
    expect(configFrom({}).sampleProject).toBe(true);
    expect(configFrom({ PINPOINT_SAMPLE_PROJECT: "on" }).sampleProject).toBe(true);
  });

  it("is not made when turned off, as the Docker image does: a team's server starts empty", () => {
    expect(configFrom({ PINPOINT_SAMPLE_PROJECT: "off" }).sampleProject).toBe(false);
  });

  it("refuses a value it does not know, rather than guess", () => {
    expect(() => configFrom({ PINPOINT_SAMPLE_PROJECT: "no" })).toThrow('Pinpoint: PINPOINT_SAMPLE_PROJECT "no" is not "on" or "off".');
  });
});

describe("a setting written wrongly (D-143)", () => {
  it("stops the server at a misspelt name, saying which setting it most likely meant", () => {
    expect(() => configFrom({ PINPOINT_DATABSE_URL: "postgres://elsewhere/pinpoint" }, "linux")).toThrow(
      'Pinpoint: PINPOINT_DATABSE_URL is not a setting Pinpoint knows. Did you mean PINPOINT_DATABASE_URL?\nThe server\'s settings are listed in docs/running.md, under "Every setting".',
    );
    expect(() => configFrom({ PINPOINT_PICTURES_BUCKET: "s3://b" }, "linux")).toThrow("Did you mean PINPOINT_PICTURE_BUCKET?");
  });

  it("guesses nothing when no setting is close, and names every wrong one, a line each", () => {
    let said = "";
    try {
      configFrom({ PINPOINT_COLOUR: "blue", PINPOINT_MOD: "team" }, "linux");
    } catch (error) {
      said = (error as Error).message;
    }
    expect(said.split("\n")).toEqual([
      "Pinpoint: PINPOINT_COLOUR is not a setting Pinpoint knows.",
      "Pinpoint: PINPOINT_MOD is not a setting Pinpoint knows. Did you mean PINPOINT_MODE?",
      'The server\'s settings are listed in docs/running.md, under "Every setting".',
    ]);
  });

  it("says a name in small letters is not read where case counts, and lets it be on Windows, where it is read", () => {
    expect(() => configFrom({ pinpoint_mode: "team" }, "linux")).toThrow("Pinpoint: pinpoint_mode is not read: settings are written in capitals, as PINPOINT_MODE.");
    expect(() => configFrom({ pinpoint_mode: "team" }, "win32")).not.toThrow();
  });

  it("lets be the names other parts of Pinpoint read, its tests' names, and every name not its own", () => {
    const others = Object.fromEntries(OTHER_PINPOINT_NAMES.map((name) => [name, "x"]));
    expect(() => configFrom({ ...others, PINPOINT_TEST_STORE: "sqlite", AWS_REGION: "auto", DATABASE_URL: "postgres://another-app", PATH: "/bin" }, "linux")).not.toThrow();
  });

  it("counts letters added, removed and changed", () => {
    expect([editDistance("MODE", "MODE"), editDistance("MOD", "MODE"), editDistance("DATABSE_URL", "DATABASE_URL"), editDistance("", "ABC"), editDistance("KITTEN", "SITTING")]).toEqual([0, 1, 1, 3, 3]);
  });

  // A name some part of Pinpoint reads but the list does not know would stop the server wherever
  // that part's setting is set beside it.
  it("knows every PINPOINT_ name Pinpoint's own code reads", () => {
    const known = new Set<string>([...SERVER_SETTINGS, ...OTHER_PINPOINT_NAMES]);
    const skip = new Set(["node_modules", "dist", "__tests__", "spikes", "site", "coverage"]);
    const found = new Map<string, string>();
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (skip.has(entry.name) || entry.name.startsWith(".")) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx|mjs|js|ya?ml)$|^Dockerfile$/.test(entry.name) && !full.endsWith("known-settings.ts")) {
          for (const name of fs.readFileSync(full, "utf8").match(/PINPOINT_[A-Z0-9_]+/g) ?? []) {
            if (!name.startsWith("PINPOINT_TEST_") && !known.has(name)) found.set(name, path.relative(repo, full));
          }
        }
      }
    };
    for (const top of ["packages", "apps", "e2e", "tools", "deploy", "docker"]) walk(path.join(repo, top));
    for (const file of ["Dockerfile", "package.json"]) {
      for (const name of fs.readFileSync(path.join(repo, file), "utf8").match(/PINPOINT_[A-Z0-9_]+/g) ?? []) if (!name.startsWith("PINPOINT_TEST_") && !known.has(name)) found.set(name, file);
    }
    expect(Object.fromEntries(found)).toEqual({});
  });

  it("is listed with each of its settings in the guide's table of settings", () => {
    const guide = fs.readFileSync(path.join(repo, "docs", "running.md"), "utf8");
    const table = guide.slice(guide.indexOf("## Every setting"), guide.indexOf("\n## ", guide.indexOf("## Every setting") + 1));
    expect(guide).toContain("## Every setting");
    expect(SERVER_SETTINGS.filter((name) => !table.includes(`\`${name}\``))).toEqual([]);
  });
});

describe("the port (D-143)", () => {
  it("is 3475 unless set", () => {
    expect(configFrom({}).port).toBe(3475);
  });

  it("takes the PORT a hosting service passes, in team mode, when PINPOINT_PORT is not set", () => {
    expect(configFrom({ PINPOINT_MODE: "team", PORT: "10000" }).port).toBe(10000);
    expect(configFrom({ PINPOINT_MODE: "team", PORT: "10000", PINPOINT_PORT: "3480" }).port).toBe(3480);
  });

  it("stays on its own in local mode, where PORT is often another app's", () => {
    expect(configFrom({ PORT: "3000" }).port).toBe(3475);
  });

  it("refuses a port that is not one, naming the setting it came from", () => {
    expect(() => configFrom({ PINPOINT_MODE: "team", PORT: "eighty" })).toThrow('Pinpoint: PORT "eighty" is not a port.');
    expect(() => configFrom({ PINPOINT_PORT: "70000" })).toThrow('Pinpoint: PINPOINT_PORT "70000" is not a port.');
    expect(() => configFrom({ PINPOINT_PORT: "" })).toThrow('Pinpoint: PINPOINT_PORT "" is not a port.');
    expect(() => configFrom({ PINPOINT_PORT: "1e3" })).toThrow('Pinpoint: PINPOINT_PORT "1e3" is not a port.');
  });
});

describe("the copy installed from npm (D-206)", () => {
  const cwd = path.resolve("/work/shop");
  const installed = configFrom({}, process.platform, { packed: true, cwd });

  it("keeps its database file and pictures in pinpoint-data, in the folder it starts in", () => {
    expect(installed.databaseUrl).toBe(`sqlite:${path.join(cwd, "pinpoint-data", "pinpoint.db")}`);
    expect(installed.pictureDir).toBe(path.join(cwd, "pinpoint-data", "pictures"));
    expect(installed.pictures).toEqual({ kind: "folder", dir: path.join(cwd, "pinpoint-data", "pictures") });
  });

  it("serves the widget and inbox from inside its own package, and makes no sample project", () => {
    expect(path.basename(installed.widgetDir)).toBe("widget");
    expect(path.basename(installed.inboxDir)).toBe("inbox");
    expect(installed.widgetDir).not.toContain(`${path.sep}dist`);
    expect(installed.sampleProject).toBe(false);
  });

  it("still takes every setting given", () => {
    const set = configFrom(
      { PINPOINT_DATABASE_URL: "postgres://a@b/c", PINPOINT_PICTURE_DIR: "/p", PINPOINT_WIDGET_DIR: "/w", PINPOINT_INBOX_DIR: "/i", PINPOINT_SAMPLE_PROJECT: "on" },
      process.platform,
      { packed: true, cwd },
    );
    expect([set.databaseUrl, set.pictureDir, set.widgetDir, set.inboxDir, set.sampleProject]).toEqual([
      "postgres://a@b/c",
      path.resolve("/p"),
      path.resolve("/w"),
      path.resolve("/i"),
      true,
    ]);
  });

  it("is not what runs from the source, which keeps the repo's own defaults", () => {
    expect(PACKED).toBe(false);
    const source = configFrom({});
    expect(source.databaseUrl).toBe(DEFAULT_DATABASE_URL);
    expect(source.widgetDir.endsWith(path.join("widget", "dist"))).toBe(true);
    expect(source.sampleProject).toBe(true);
  });
});
