// Moving an old line through a diff's change blocks (design.md 14.4).
import { describe, expect, it } from "vitest";
import { mapLine, parseHunks } from "../hunks";
import { nearestTag } from "../find-tag";

describe("reading change blocks", () => {
  it("reads each header, with a missing count meaning one", () => {
    const diff = ["diff --git a/x.tsx b/x.tsx", "@@ -3 +3,2 @@", "-a", "+b", "+c", "@@ -10,0 +12,4 @@ function X()", "+d", "@@ -20,2 +25,0 @@"].join("\n");
    expect(parseHunks(diff)).toEqual([
      { oldStart: 3, oldCount: 1, newStart: 3, newCount: 2 },
      { oldStart: 10, oldCount: 0, newStart: 12, newCount: 4 },
      { oldStart: 20, oldCount: 2, newStart: 25, newCount: 0 },
    ]);
  });

  it("a diff with no blocks moves nothing", () => {
    expect(parseHunks("")).toEqual([]);
    expect(mapLine([], 40)).toEqual({ line: 40, inChange: false });
  });
});

describe("moving a line", () => {
  // Old line 3 became two lines; four lines were added after old 10; old 20-21 were removed.
  const hunks = parseHunks("@@ -3 +3,2 @@\n@@ -10,0 +12,4 @@\n@@ -20,2 +25,0 @@");

  it("above every change, it stays", () => {
    expect(mapLine(hunks, 2)).toEqual({ line: 2, inChange: false });
  });

  it("below changes, it moves by what was added and removed above it", () => {
    expect(mapLine(hunks, 5)).toEqual({ line: 6, inChange: false }); // +1
    expect(mapLine(hunks, 10)).toEqual({ line: 11, inChange: false }); // lines added after 10 do not move 10
    expect(mapLine(hunks, 11)).toEqual({ line: 16, inChange: false }); // +1 +4
    expect(mapLine(hunks, 30)).toEqual({ line: 33, inChange: false }); // +1 +4 -2
  });

  it("an edited line is a change, at the same place in its block", () => {
    expect(mapLine(hunks, 3)).toEqual({ line: 3, inChange: true });
  });

  it("a removed line is a change, at the line just before where it was", () => {
    expect(mapLine(hunks, 21)).toEqual({ line: 25, inChange: true });
  });

  it("a block that shrank gives its last new line", () => {
    expect(mapLine(parseHunks("@@ -5,4 +5,2 @@"), 8)).toEqual({ line: 6, inChange: true });
  });

  it("lines removed at the very top never give line 0", () => {
    expect(mapLine(parseHunks("@@ -1,2 +0,0 @@"), 1)).toEqual({ line: 1, inChange: true });
  });
});

describe("finding the tag", () => {
  const lines = ["export function Card() {", "  return (", "    <section>", "      <CardTitle", '        size="s"', "      />", "      <p>x</p>", "      <Card.Body>", "    </section>"];

  it("on the line itself", () => {
    expect(nearestTag(lines, "p", 7)).toBe(7);
  });

  it("the nearest either way, preferring above on a tie", () => {
    // <p> on lines 7 and 9, looking from 8: both one line away.
    expect(nearestTag([...lines.slice(0, 8), "<p>y</p>"], "p", 8)).toBe(7);
    expect(nearestTag([...lines.slice(0, 8), "<p>y</p>"], "p", 9)).toBe(9);
  });

  it("a whole tag name only: <CardTitle is not <Card, and props may start on the next line", () => {
    expect(nearestTag(lines, "Card", 4)).toBeNull();
    expect(nearestTag(lines, "CardTitle", 1)).toBe(4);
    expect(nearestTag(lines, "Card.Body", 1)).toBe(8);
  });

  it("not further than it may look", () => {
    expect(nearestTag(lines, "p", 1, 3)).toBeNull();
  });
});
