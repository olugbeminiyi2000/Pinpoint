// What a commit naming a comment does to it (design.md 12.4, D-113): the same rules as by hand.
import { describe, expect, it } from "vitest";
import { planCommit, planDeployCommit } from "../status-rules";

const ALL = { claim: true, fix: true, any: false };
const at = (status: Parameters<typeof planCommit>[0]["status"], claimedByActor = false, passedToActor = false) => ({ status, claimedByActor, passedToActor });

describe("a commit that says it fixes a comment", () => {
  it("claims and fixes an open or reopened comment in one step, for whoever may claim and fix", () => {
    expect(planCommit(at("open"), true, ALL)).toEqual({ kind: "fix", claimFirst: true, note: null });
    expect(planCommit(at("reopened"), true, ALL)).toEqual({ kind: "fix", claimFirst: true, note: null });
  });

  it("fixes one its sender already holds, without claiming it again", () => {
    expect(planCommit(at("in_progress", true), true, ALL)).toEqual({ kind: "fix", claimFirst: false, note: null });
    expect(planCommit(at("in_progress", true), true, { claim: false, fix: true, any: false })).toEqual({ kind: "fix", claimFirst: false, note: null });
  });

  it("never takes a comment someone else holds: it is only mentioned, saying why", () => {
    expect(planCommit(at("in_progress"), true, ALL)).toEqual({ kind: "mention", note: "The commit says it fixes this, but someone else is working on it." });
  });

  it("fixes one passed on to its sender, or for an Owner or Admin, as by hand (D-177)", () => {
    expect(planCommit(at("in_progress", false, true), true, ALL)).toEqual({ kind: "fix", claimFirst: false, note: null });
    expect(planCommit(at("in_progress"), true, { ...ALL, any: true })).toEqual({ kind: "fix", claimFirst: false, note: null });
  });

  it("only mentions one already fixed or closed", () => {
    expect(planCommit(at("fixed"), true, ALL)).toEqual({ kind: "mention", note: "The commit says it fixes this, but it is already fixed." });
    expect(planCommit(at("accepted"), true, ALL)).toEqual({ kind: "mention", note: "The commit says it fixes this, but it is already accepted and closed." });
    expect(planCommit(at("wont_do"), true, ALL)).toEqual({ kind: "mention", note: "The commit says it fixes this, but it is already marked won't do." });
  });

  it("only mentions, saying why, when its sender may not claim or may not fix", () => {
    expect(planCommit(at("open"), true, { claim: true, fix: false, any: false })).toEqual({ kind: "mention", note: "The commit says it fixes this, but its sender may not mark comments fixed." });
    expect(planCommit(at("open"), true, { claim: false, fix: true, any: false })).toEqual({ kind: "mention", note: "The commit says it fixes this, but its sender may not claim comments." });
    expect(planCommit(at("in_progress", true), true, { claim: true, fix: false, any: false })).toEqual({ kind: "mention", note: "The commit says it fixes this, but its sender may not mark comments fixed." });
  });
});

describe("a commit that only names a comment", () => {
  it("is a plain mention, whatever the comment's status", () => {
    for (const status of ["open", "in_progress", "fixed", "accepted"] as const) expect(planCommit(at(status, true), false, ALL)).toEqual({ kind: "mention", note: null });
  });
});

// A commit that went out in a deploy (12.3, D-118): the code is shipped, so the fix counts.
describe("a commit that went out in a deploy", () => {
  it("links the fix from open, reopened or in progress, whoever holds it, saying the deploy did", () => {
    for (const status of ["open", "reopened", "in_progress"] as const) {
      expect(planDeployCommit({ status }, true, "demo")).toEqual({ kind: "fix", claimFirst: false, note: "Linked by the deploy to demo." });
    }
  });
  it("only mentions one already fixed, live or closed, and one only named", () => {
    expect(planDeployCommit({ status: "live" }, true, "demo")).toEqual({ kind: "mention", note: "The commit says it fixes this, but it is already fixed and live." });
    expect(planDeployCommit({ status: "wont_do" }, true, "production")).toEqual({ kind: "mention", note: "The commit says it fixes this, but it is already marked won't do." });
    expect(planDeployCommit({ status: "open" }, false, "demo")).toEqual({ kind: "mention", note: null });
  });
});
