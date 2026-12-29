import { describe, expect, it } from "vitest";
import { CLOSE_WORDS_MAX, closeWords, editDistance, readSearch, stemWord, wordsOf } from "../comment/search-words";

describe("the words a comment is found by (13.2, D-149)", () => {
  it("folds capitals and accents, and cuts every form of a word to one stem", () => {
    expect(wordsOf("Budgets budgeting BUDGETED budget")).toEqual(["budget"]);
    expect(wordsOf("Résumé")).toEqual(["resume"]);
    expect(wordsOf("companies")).toEqual(["company"]);
    expect(wordsOf("stopped running")).toEqual(["stop", "run"]);
    expect(wordsOf("classes bus analysis")).toEqual(["class", "bus", "analysis"]);
    expect(wordsOf("filling")).toEqual(["fill"]); // ll stays
    expect(wordsOf("bed sing")).toEqual(["bed", "sing"]); // too short to cut
  });

  it("takes letters and digits as words, parts at anything else, and leaves out common words", () => {
    expect(wordsOf("src/components/page-header.tsx")).toEqual(["src", "component", "page", "header", "tsx"]);
    expect(wordsOf("The total is wrong on the 404 page")).toEqual(["total", "wrong", "404", "page"]);
    expect(wordsOf("a the of")).toEqual([]);
    expect(wordsOf(`${"x".repeat(41)} ok`)).toEqual(["ok"]); // a word too long to be one
    expect(wordsOf("数据 報告")).toEqual(["数据", "報告"]); // any alphabet
  });

  it("keeps a word with digits as it is", () => {
    expect(stemWord("v2s")).toBe("v2s");
    expect(stemWord("404s")).toBe("404s");
  });
});

describe("reading the search box", () => {
  it("parts words from the filters typed with them", () => {
    expect(readSearch("status:open,in-progress kind:bug file:src/overview by:alex page:/acme/overview Turn over")).toEqual({
      words: ["turn", "over"],
      lastIsWhole: false,
      status: ["open", "in_progress"],
      kind: ["bug"],
      file: "src/overview",
      page: "/acme/overview",
      by: "alex",
      number: undefined,
    });
  });

  it("reads a comment's number written either way", () => {
    expect(readSearch("#42").number).toBe(42);
    expect(readSearch("SAMPLE-12").number).toBe(12);
    expect(readSearch("#0").number).toBeUndefined();
    expect(readSearch("#0").words).toEqual(["0"]);
  });

  it("knows when the last word may still be being typed", () => {
    expect(readSearch("net").lastIsWhole).toBe(false);
    expect(readSearch("net ").lastIsWhole).toBe(true);
    expect(readSearch("net status:open").lastIsWhole).toBe(true);
    expect(readSearch("").lastIsWhole).toBe(true);
  });

  it("takes an unknown name before a colon as words", () => {
    expect(readSearch("http://x total:9").words).toEqual(["http", "x", "total", "9"]);
  });
});

describe("words a typo away", () => {
  const known = ["turnover", "budget", "revenue", "cat", "car", "overview", "over", "overall"];

  it("counts a letter changed, added, taken away, or two swapped as one change", () => {
    expect(editDistance("turnovr", "turnover", 2)).toBe(1);
    expect(editDistance("budegt", "budget", 2)).toBe(1); // swapped
    expect(editDistance("revnue", "revenue", 2)).toBe(1);
    expect(editDistance("kitten", "sitting", 5)).toBe(3);
    expect(editDistance("a", "abcdef", 2)).toBe(3); // too far: not worked out
  });

  it("finds the project's words a searched word may mean, the word itself first", () => {
    expect(closeWords("turnovr", known, false)).toEqual(["turnovr", "turnover"]);
    expect(closeWords("budget", known, false)).toEqual(["budget"]);
    expect(closeWords("cat", known, false)).toEqual(["cat"]); // no typo in a word of 3 letters
    expect(closeWords("overveiw", known, false)).toEqual(["overveiw", "overview"]);
  });

  it("adds the words a still-growing word starts", () => {
    expect(closeWords("over", known, true)).toEqual(["over", "overall", "overview"]);
    expect(closeWords("over", known, false)).toEqual(["over"]);
    expect(closeWords("o", known, true)).toEqual(["o"]); // one letter starts too much
  });

  it("gives at most a set number", () => {
    const many = Array.from({ length: 100 }, (_, i) => `budget${String.fromCharCode(97 + (i % 26))}${i}`);
    expect(closeWords("budget", many, true)).toHaveLength(CLOSE_WORDS_MAX);
  });
});
