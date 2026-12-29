import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { normaliseFolder, SourceFolderError, sourceCondition } from "../source-condition";

// A made-up host app folder with a few source folders.
let root: string;
beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "pp-source-"));
  for (const dir of ["src/app", "app", "components", "src.v2", "apps/web/src"]) {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
  }
  fs.writeFileSync(path.join(root, "notes.txt"), "not a folder");
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

// Turbopack gives the condition the file path relative to the app, with "/" separators.
function matches(folders: string[], file: string): boolean {
  return sourceCondition(folders, root).all[1].path.test(file);
}

describe("sourceCondition", () => {
  it("uses src when no folders are given", () => {
    const condition = sourceCondition(undefined, root);
    expect(condition.all[0]).toEqual({ not: "foreign" });
    expect(condition.all[1].path.test("src/app/page.tsx")).toBe(true);
  });

  it("matches files inside the folder and below it", () => {
    expect(matches(["src"], "src/page.tsx")).toBe(true);
    expect(matches(["src"], "src/overview/components/turnover-card.tsx")).toBe(true);
  });

  it("does not match a folder that only starts with the same letters", () => {
    expect(matches(["src"], "srcx/page.tsx")).toBe(false);
    expect(matches(["src"], "src.v2/page.tsx")).toBe(false);
  });

  it("does not match the same folder name deeper in the tree", () => {
    expect(matches(["src"], "node_modules/some-package/src/index.tsx")).toBe(false);
    expect(matches(["src"], "apps/web/src/page.tsx")).toBe(false);
  });

  it("matches any of several folders", () => {
    expect(matches(["app", "components"], "app/layout.tsx")).toBe(true);
    expect(matches(["app", "components"], "components/card.tsx")).toBe(true);
    expect(matches(["app", "components"], "src/app/page.tsx")).toBe(false);
  });

  it("treats dots in a folder name as dots, not as any letter", () => {
    expect(matches(["src.v2"], "src.v2/page.tsx")).toBe(true);
    expect(matches(["src.v2"], "srcxv2/page.tsx")).toBe(false);
  });

  it("accepts a nested folder", () => {
    expect(matches(["apps/web/src"], "apps/web/src/page.tsx")).toBe(true);
    expect(matches(["apps/web/src"], "apps/other/src/page.tsx")).toBe(false);
  });

  it("accepts the folder written in other ways", () => {
    for (const written of ["./src", "src/", "./src/", " src ", "src\\app", "src//app"]) {
      expect(() => sourceCondition([written], root)).not.toThrow();
    }
    expect(matches(["src\\app"], "src/app/page.tsx")).toBe(true);
  });

  it("refuses an empty list", () => {
    expect(() => sourceCondition([], root)).toThrow(SourceFolderError);
  });

  it("refuses the whole app, absolute paths, .. and node_modules", () => {
    for (const bad of [".", "./", "", "/src", "C:/app/src", path.join(root, "src"), "../other", "src/../..", "node_modules", "node_modules/pkg"]) {
      expect(() => sourceCondition([bad], root), bad).toThrow(SourceFolderError);
    }
  });

  it("refuses a folder that does not exist, naming it", () => {
    expect(() => sourceCondition(["scr"], root)).toThrow(/"scr" does not exist/);
  });

  it("refuses a file given as a folder", () => {
    expect(() => sourceCondition(["notes.txt"], root)).toThrow(SourceFolderError);
  });
});

describe("normaliseFolder", () => {
  it("turns every way of writing a folder into one form", () => {
    expect(normaliseFolder("./src/")).toBe("src");
    expect(normaliseFolder("src\\app")).toBe("src/app");
    expect(normaliseFolder("src//app/")).toBe("src/app");
  });
});
