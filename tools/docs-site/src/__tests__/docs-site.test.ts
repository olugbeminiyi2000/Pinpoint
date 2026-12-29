import { describe, expect, it } from "vitest";
import { learningCards } from "../cards";
import { readLayer, readRoles } from "../layers";
import { anchorId, resolveLink } from "../links";
import { renderDoc } from "../render";
import { makeSlugger, plainHeading, slug } from "../slug";

describe("slug", () => {
  it("makes the anchor GitHub makes", () => {
    expect(slug("L-002: What a build does to code (minifying)")).toBe("l-002-what-a-build-does-to-code-minifying");
    expect(slug("1. What it does")).toBe("1-what-it-does");
    expect(slug("Use `data-pp` *here*")).toBe("use-data-pp-here");
  });

  it("drops link targets from a heading, keeping the words", () => {
    expect(plainHeading("See [design.md](../design.md) now")).toBe("See design.md now");
  });

  it("numbers a repeated heading -1, -2 within one document", () => {
    const next = makeSlugger();
    expect([next("Tests"), next("Tests"), next("Tests")]).toEqual(["tests", "tests-1", "tests-2"]);
    expect(makeSlugger()("Tests")).toBe("tests");
  });
});

describe("resolveLink", () => {
  const docs = new Map([
    ["README.md", "overview"],
    ["01-build-plugin.md", "layer-1"],
    ["../learning-log.md", "ideas"],
  ]);

  it("turns a link to another document into a place on the page", () => {
    expect(resolveLink("01-build-plugin.md#tests", "overview", docs)).toEqual({ kind: "page", href: "#layer-1--tests" });
    expect(resolveLink("./README.md", "layer-1", docs)).toEqual({ kind: "page", href: "#overview" });
    expect(resolveLink("../learning-log.md#l-002-x", "layer-1", docs)).toEqual({ kind: "page", href: "#ideas--l-002-x" });
  });

  it("keeps a link to a heading in the same document inside that document", () => {
    expect(resolveLink("#tests", "layer-1", docs)).toEqual({ kind: "page", href: `#${anchorId("layer-1", "tests")}` });
  });

  it("keeps outside links and marks repo files that are not on the page", () => {
    expect(resolveLink("https://example.com/a", "overview", docs)).toEqual({ kind: "outside", href: "https://example.com/a" });
    expect(resolveLink("../design.md#4-6", "overview", docs)).toEqual({ kind: "repo", path: "../design.md" });
  });
});

describe("layers", () => {
  const drawing = [
    "[1] build plugin ........ stamps a short id on every element",
    "                          and writes the manifest",
    "        |",
    "[2] manifest ............ maps each id to file and line",
  ].join("\n");

  it("reads each layer's role, joining the line under it", () => {
    const roles = readRoles(drawing);
    expect(roles.get(1)).toBe("stamps a short id on every element and writes the manifest");
    expect(roles.get(2)).toBe("maps each id to file and line");
  });

  it("reads a table row, with the page link and whether it has started", () => {
    const roles = readRoles(drawing);
    expect(readLayer(["1", "Build plugin", "[01-build-plugin.md](01-build-plugin.md)", "Proven in the stamping spike"], roles)).toEqual({
      number: 1,
      name: "Build plugin",
      role: "stamps a short id on every element and writes the manifest",
      page: "01-build-plugin.md",
      status: "Proven in the stamping spike",
      started: true,
    });
    const later = readLayer(["2", "Manifest", "written in M1", "Designed (design.md 4.6)"], roles);
    expect(later.page).toBeNull();
    expect(later.started).toBe(false);
  });
});

describe("learningCards", () => {
  const log = [
    "# Learning log",
    "",
    "## Card template",
    "",
    "```markdown",
    "## L-000: Name of the idea",
    "```",
    "",
    "## Index",
    "",
    "## L-001: First",
    "",
    "Body one.",
    "",
    "```ts",
    "## not a heading",
    "```",
    "",
    "## L-002: Second",
    "",
    "Body two.",
    "",
    "## My questions",
    "",
    "Private.",
    "",
    "## L-030: Written after the question box",
    "",
    "Body thirty.",
  ].join("\n");

  it("takes every card and nothing else, ignoring headings inside code", () => {
    const cards = learningCards(log);
    expect(cards.startsWith("## L-001: First")).toBe(true);
    expect(cards).toContain("## not a heading");
    expect(cards).toContain("Body two.");
    expect(cards.trimEnd().endsWith("Body thirty.")).toBe(true);
    expect(cards).not.toContain("Private.");
    expect(cards).not.toContain("L-000");
    expect(cards).not.toContain("My questions");
  });

  it("gives nothing when there are no cards", () => {
    expect(learningCards("# Log\n\n## Index\n")).toBe("");
  });
});

describe("the page's own tooltip (D-067)", () => {
  it("says where a repository file is with the page's tooltip, never the browser's title box", () => {
    const { html } = renderDoc("See [the toolbar](../packages/widget/src/ui/toolbar.tsx).", "layer-6", new Map());
    expect(html).toContain('<span class="ref" tabindex="0" data-hint="In the repository: ../packages/widget/src/ui/toolbar.tsx">the toolbar</span>');
    expect(html).not.toMatch(/\stitle=/);
  });
});
