// What a commit message says about comments (design.md 12.4, D-113).
import { describe, expect, it } from "vitest";
import { firstLine, isProjectNumber, readCommitWords } from "../commit-words";

describe("reading a commit message", () => {
  it("links with Fixes, Fixed or Fix in any case, and lists several numbers", () => {
    expect(readCommitWords("Fixes SAMPLE-12")).toEqual({ fixes: ["SAMPLE-12"], mentions: [] });
    expect(readCommitWords("fixed SAMPLE-3")).toEqual({ fixes: ["SAMPLE-3"], mentions: [] });
    expect(readCommitWords("Total after refunds\n\nFIX: SAMPLE-4")).toEqual({ fixes: ["SAMPLE-4"], mentions: [] });
    expect(readCommitWords("Fixes SAMPLE-12, SAMPLE-14 and SAMPLE-15 & SAMPLE-16")).toEqual({ fixes: ["SAMPLE-12", "SAMPLE-14", "SAMPLE-15", "SAMPLE-16"], mentions: [] });
  });

  it("only mentions a number written without those words", () => {
    expect(readCommitWords("Tidy the chart, see SAMPLE-12")).toEqual({ fixes: [], mentions: ["SAMPLE-12"] });
    expect(readCommitWords("Fixes SAMPLE-1; also touches SAMPLE-2")).toEqual({ fixes: ["SAMPLE-1"], mentions: ["SAMPLE-2"] });
    // A list ends where something other than a joining word comes.
    expect(readCommitWords("Fixes SAMPLE-1 in the chart, SAMPLE-2 later")).toEqual({ fixes: ["SAMPLE-1"], mentions: ["SAMPLE-2"] });
  });

  it("does not take fix from inside another word, nor a number from inside another", () => {
    expect(readCommitWords("Prefix SAMPLE-1")).toEqual({ fixes: [], mentions: ["SAMPLE-1"] });
    expect(readCommitWords("Fixture SAMPLE-1")).toEqual({ fixes: [], mentions: ["SAMPLE-1"] });
    expect(readCommitWords("XSAMPLE-1x and SAMPLE-12a")).toEqual({ fixes: [], mentions: [] });
    expect(readCommitWords("Fixes the sample-12 chart")).toEqual({ fixes: [], mentions: [] });
    expect(readCommitWords("Bump to v2")).toEqual({ fixes: [], mentions: [] });
  });

  it("names each number once", () => {
    expect(readCommitWords("Fixes SAMPLE-1. Fixes SAMPLE-1 again, and see SAMPLE-1")).toEqual({ fixes: ["SAMPLE-1"], mentions: [] });
  });

  it("with a project key, keeps only that project's own numbers (D-118)", () => {
    const message = "Fixes SAMPLE-12, OTHER-3\n\nMoved to UTF-8, see SAMPLE-14, ISO-8601 and SAMPLES-2.";
    expect(readCommitWords(message, "sample")).toEqual({ fixes: ["SAMPLE-12"], mentions: ["SAMPLE-14"] });
    expect(readCommitWords(message, "utf")).toEqual({ fixes: [], mentions: ["UTF-8"] });
    expect(isProjectNumber("SAMPLE-12", "sample")).toBe(true);
    expect(isProjectNumber("SAMPLES-2", "sample")).toBe(false);
    expect(isProjectNumber("SAMPLE-0", "sample")).toBe(false);
    expect(isProjectNumber("MY-APP-7", "my-app")).toBe(true);
  });

  it("keeps the first line that has words, as the note", () => {
    expect(firstLine("\n  Total after refunds  \n\nFixes SAMPLE-12")).toBe("Total after refunds");
    expect(firstLine("x".repeat(300))).toHaveLength(200);
  });
});
