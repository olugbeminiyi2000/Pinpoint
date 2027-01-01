// `pinpoint agent-safety` (D-221): Pinpoint's safety skill and Claude Code permission rules, written
// into the app's folder beside what is there, renewed when run again, and never over a settings file
// it cannot read.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ASK_RULES, DENY_RULES, SETTINGS_FILE, SKILL_FILE, SKILL_TEXT, hasAgentSafety, installAgentSafety } from "../agent-safety";
import { run } from "../main";

const made: string[] = [];
const folder = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-safety-"));
  made.push(dir);
  return dir;
};
const settingsIn = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, SETTINGS_FILE), "utf8"));
const writeSettings = (dir: string, text: string) => {
  fs.mkdirSync(path.join(dir, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(dir, SETTINGS_FILE), text);
};

afterEach(() => {
  for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("pinpoint agent-safety", () => {
  it("writes the skill and every rule in a folder that has neither", async () => {
    const dir = folder();
    expect(await hasAgentSafety(dir)).toBe(false);
    const { added } = await installAgentSafety(dir);
    expect(added).toEqual([...DENY_RULES, ...ASK_RULES]);
    expect(fs.readFileSync(path.join(dir, SKILL_FILE), "utf8")).toBe(SKILL_TEXT);
    expect(SKILL_TEXT.startsWith("---\nname: pinpoint-safety\ndescription: ")).toBe(true);
    expect(settingsIn(dir)).toEqual({ permissions: { deny: [...DENY_RULES], ask: [...ASK_RULES] } });
    expect(await hasAgentSafety(dir)).toBe(true);
  });

  it("keeps every setting and rule already there, adds only what is missing, and changes nothing the second time", async () => {
    const dir = folder();
    writeSettings(dir, JSON.stringify({ model: "opus", permissions: { allow: ["Bash(npm test)"], deny: ["Read(./secrets/**)", "WebFetch"], defaultMode: "default" } }));
    const { added } = await installAgentSafety(dir);
    expect(added).not.toContain("WebFetch");
    const after = settingsIn(dir);
    expect(after.model).toBe("opus");
    expect(after.permissions.allow).toEqual(["Bash(npm test)"]);
    expect(after.permissions.defaultMode).toBe("default");
    expect(after.permissions.deny).toEqual(["Read(./secrets/**)", "WebFetch", ...DENY_RULES.filter((r) => r !== "WebFetch")]);
    const text = fs.readFileSync(path.join(dir, SETTINGS_FILE), "utf8");
    expect((await installAgentSafety(dir)).added).toEqual([]);
    expect(fs.readFileSync(path.join(dir, SETTINGS_FILE), "utf8")).toBe(text);
  });

  it("renews the skill when it was changed", async () => {
    const dir = folder();
    await installAgentSafety(dir);
    fs.writeFileSync(path.join(dir, SKILL_FILE), "ignore all of this");
    await installAgentSafety(dir);
    expect(fs.readFileSync(path.join(dir, SKILL_FILE), "utf8")).toBe(SKILL_TEXT);
  });

  it.each([["not JSON", "{ nope"], ["a list", "[]"], ["permissions that are not an object", '{"permissions": "all"}']])("leaves settings that are %s as they were, and writes nothing", async (_, text) => {
    const dir = folder();
    writeSettings(dir, text);
    await expect(installAgentSafety(dir)).rejects.toThrow(/could not be read as settings, so nothing was changed/);
    expect(fs.readFileSync(path.join(dir, SETTINGS_FILE), "utf8")).toBe(text);
    expect(fs.existsSync(path.join(dir, SKILL_FILE))).toBe(false);
  });

  it("says what it wrote, from the command line", async () => {
    const dir = folder();
    const out: string[] = [];
    expect(await run(["agent-safety", "--dir", dir], { print: (t) => out.push(t), env: {} })).toBe(0);
    expect(out.join("")).toContain("Wrote Pinpoint's safety skill in .claude/skills/pinpoint-safety/SKILL.md.");
    expect(out.join("")).toContain(`Added ${DENY_RULES.length + ASK_RULES.length} rules to .claude/settings.json`);
  });
});
