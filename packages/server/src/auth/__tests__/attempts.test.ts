// Slowing wrong tries (attempts.ts): free tries, then waits that double up to a cap, cleared by a
// right try, forgotten after an hour of quiet.
import { describe, expect, it } from "vitest";
import { Attempts, waitWords, type AttemptRules } from "../attempts";

const RULES: AttemptRules = { free: 3, firstWaitMs: 10_000, maxWaitMs: 60_000, forgetAfterMs: 3_600_000 };

function attempts() {
  let now = 1_000_000;
  const a = new Attempts(RULES, () => now);
  return { a, pass: (ms: number) => (now += ms) };
}

describe("slowing wrong tries", () => {
  it("lets the free tries through, then asks for a wait that doubles each time, up to the cap", () => {
    const { a, pass } = attempts();
    a.failed("k");
    a.failed("k");
    expect(a.check("k")).toBeNull();
    a.failed("k"); // the third: free tries used up
    expect(a.check("k")).toEqual({ waitSeconds: 10 });
    pass(10_000);
    expect(a.check("k")).toBeNull();
    a.failed("k");
    expect(a.check("k")).toEqual({ waitSeconds: 20 });
    pass(20_000);
    a.failed("k");
    expect(a.check("k")).toEqual({ waitSeconds: 40 });
    pass(40_000);
    a.failed("k");
    expect(a.check("k")).toEqual({ waitSeconds: 60 }); // 80 s, held at the cap
  });

  it("keeps each key apart, and clears one on a right try", () => {
    const { a } = attempts();
    for (let i = 0; i < 3; i++) a.failed("ada");
    expect(a.check("ada")).not.toBeNull();
    expect(a.check("grace")).toBeNull();
    a.cleared("ada");
    expect(a.check("ada")).toBeNull();
  });

  it("forgets a count after an hour without tries", () => {
    const { a, pass } = attempts();
    a.failed("k");
    a.failed("k");
    pass(3_600_001);
    a.failed("k"); // the first of a fresh count, so still free
    expect(a.check("k")).toBeNull();
  });

  it("says the wait in words", () => {
    expect(waitWords(1)).toBe("1 second");
    expect(waitWords(30)).toBe("30 seconds");
    expect(waitWords(60)).toBe("1 minute");
    expect(waitWords(61)).toBe("2 minutes");
  });
});
