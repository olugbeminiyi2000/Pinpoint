import { describe, expect, it } from "vitest";
import type { Permission } from "../../account/account-schemas";
import type { CommentStatus } from "../comment-schemas";
import { allowedActions, STANDING_OF } from "../comment-rules";

const ALL: Permission[] = ["view", "reply", "claim", "fix", "answer", "wont_do", "accept", "pass_on", "release_any"];
const facts = (status: CommentStatus, more: Partial<Parameters<typeof allowedActions>[0]> = {}) => ({ status, kind: "bug" as const, madeByMe: false, claimedByMe: false, passedToMe: false, ...more });

describe("what a person may do to a comment", () => {
  it("follows the status, for a role holding everything", () => {
    const by: Record<CommentStatus, string[]> = {
      open: ["claim", "pass", "wont_do"],
      reopened: ["claim", "pass", "wont_do"],
      in_progress: ["fix", "unclaim", "pass", "wont_do"],
      fixed: ["accept", "reopen", "pass"],
      live: ["accept", "reopen", "pass"],
      answered: ["accept", "reopen", "pass"],
      accepted: [],
      wont_do: ["reopen"],
    };
    for (const [status, actions] of Object.entries(by)) expect(allowedActions(facts(status as CommentStatus), ALL), status).toEqual(actions);
  });

  it("offers answering only on a question still open", () => {
    expect(allowedActions(facts("open", { kind: "question" }), ALL)).toEqual(["claim", "answer", "pass", "wont_do"]);
    expect(allowedActions(facts("fixed", { kind: "question" }), ALL)).not.toContain("answer");
  });

  it("lets accept_own check only what the person made", () => {
    const reviewer: Permission[] = ["view", "reply", "accept_own", "pass_on"];
    expect(allowedActions(facts("fixed", { madeByMe: true }), reviewer)).toEqual(["accept", "reopen", "pass"]);
    expect(allowedActions(facts("fixed"), reviewer)).toEqual(["pass"]);
  });

  it("lets go of a claim only for whoever holds it, unless the role may release any", () => {
    const developer: Permission[] = ["view", "claim", "fix"];
    expect(allowedActions(facts("in_progress", { claimedByMe: true }), developer)).toEqual(["fix", "unclaim"]);
    expect(allowedActions(facts("in_progress"), developer)).toEqual([]);
  });

  it("moves on someone else's work in progress only for whoever it was passed on to, or an Owner or Admin (D-177)", () => {
    const developer: Permission[] = ["view", "reply", "claim", "fix", "answer", "wont_do", "accept", "pass_on"];
    const question = { kind: "question" as const };
    expect(allowedActions(facts("in_progress", question), developer)).toEqual([]);
    expect(allowedActions(facts("in_progress", { ...question, claimedByMe: true }), developer)).toEqual(["fix", "answer", "unclaim", "pass", "wont_do"]);
    expect(allowedActions(facts("in_progress", { ...question, passedToMe: true }), developer)).toEqual(["fix", "answer", "pass", "wont_do"]);
    expect(allowedActions(facts("in_progress", question), ALL)).toEqual(["fix", "answer", "unclaim", "pass", "wont_do"]);
    expect(allowedActions(facts("open", question), developer)).toEqual(["claim", "answer", "pass", "wont_do"]);
    expect(allowedActions(facts("reopened"), developer)).toEqual(["claim", "pass", "wont_do"]);
    expect(allowedActions(facts("fixed"), developer)).toEqual(["pass"]);
  });

  it("checks a fix or an answer only for the comment's author, or an Owner or Admin (D-182)", () => {
    const developer: Permission[] = ["view", "reply", "claim", "fix", "answer", "wont_do", "accept", "pass_on"];
    for (const status of ["fixed", "live", "answered", "wont_do"] as const) expect(allowedActions(facts(status), developer)).not.toContain("reopen");
    expect(allowedActions(facts("answered"), developer)).toEqual(["pass"]);
    expect(allowedActions(facts("answered", { madeByMe: true }), developer)).toEqual(["accept", "reopen", "pass"]);
    expect(allowedActions(facts("wont_do", { madeByMe: true }), developer)).toEqual(["reopen"]);
    expect(allowedActions(facts("answered"), ALL)).toEqual(["accept", "reopen", "pass"]);
    expect(allowedActions(facts("answered"), ["view", "release_any", "accept_own"])).toEqual([]);
    expect(allowedActions(facts("answered", { madeByMe: true }), ["view", "release_any"])).toEqual([]);
  });

  it("offers nothing to a role that only views", () => {
    for (const status of Object.keys(STANDING_OF) as CommentStatus[]) expect(allowedActions(facts(status), ["view"])).toEqual([]);
  });
});
