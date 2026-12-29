// Which status changes a developer or an agent may make, from which statuses (design.md 12.1,
// 12.2). Kept apart from every store, so the rules are written once whatever the database (D-076):
// a store only moves a comment "from one of these, to this", in one step.
import type { CommentKind, CommentStatus, Fix, StatusChange } from "@pinpointjs/shared";

export type Move = {
  from: readonly CommentStatus[];
  to: CommentStatus;
  event: { type: "claimed" | "status" | "fix_linked"; text: string | null; commit: string | null };
  claim: "set" | "clear" | "keep"; // what happens to "claimed by"
  onlyClaimer: boolean; // only whoever claimed it may make this change
  onlyAuthor: boolean; // only whoever made it may make this change: accepting, reopening (D-182)
  // While in progress, only whoever works on it or it was passed on to (D-177): marking fixed,
  // answering, won't do. An Owner or Admin lifts it.
  onlyHolder: boolean;
  onlyKind: CommentKind | null;
  setsFix: boolean; // marks it fixed: its fix commit becomes `fixCommit`, none clearing an earlier one
  fixCommit: string | null;
};

// Not yet closed and not yet fixed: where work can start or a decision be made.
const STILL_OPEN = ["open", "in_progress", "reopened"] as const;

export function moveFor(change: StatusChange | ({ action: "fix" } & Fix)): Move {
  const plain = { claim: "keep", onlyClaimer: false, onlyAuthor: false, onlyHolder: false, onlyKind: null, setsFix: false, fixCommit: null } as const;
  switch (change.action) {
    case "claim":
      return { ...plain, from: ["open", "reopened"], to: "in_progress", event: { type: "claimed", text: null, commit: null }, claim: "set" };
    case "unclaim":
      return { ...plain, from: ["in_progress"], to: "open", event: { type: "status", text: null, commit: null }, claim: "clear", onlyClaimer: true };
    case "answer":
      return { ...plain, from: STILL_OPEN, to: "answered", event: { type: "status", text: change.text, commit: null }, onlyKind: "question", onlyHolder: true };
    case "wont_do":
      return { ...plain, from: STILL_OPEN, to: "wont_do", event: { type: "status", text: change.text, commit: null }, onlyHolder: true };
    case "fix":
      // With no commit (D-164), an earlier fix's commit is cleared, so a deploy never makes it live.
      return { ...plain, from: ["in_progress"], to: "fixed", event: { type: "fix_linked", text: change.note, commit: change.commit ?? null }, onlyHolder: true, setsFix: true, fixCommit: change.commit ?? null };
    // A fix is checked once it is fixed (a comment made on a computer never goes live) or live; an
    // answer once it is given. Reopening also takes back a won't do the asker does not agree with.
    case "accept":
      return { ...plain, from: ["fixed", "live", "answered"], to: "accepted", event: { type: "status", text: null, commit: null } };
    case "reopen":
      return { ...plain, from: ["fixed", "live", "answered", "wont_do"], to: "reopened", event: { type: "status", text: change.text, commit: null } };
  }
}

const SAID: Record<CommentStatus, string> = {
  open: "open",
  in_progress: "being worked on",
  fixed: "fixed",
  live: "fixed and live",
  accepted: "accepted and closed",
  reopened: "reopened",
  answered: "answered",
  wont_do: "marked won't do",
};

const DOING: Record<StatusChange["action"] | "fix", string> = {
  claim: "claimed",
  unclaim: "let go",
  answer: "answered",
  wont_do: "marked won't do",
  fix: "marked fixed",
  accept: "accepted",
  reopen: "reopened",
};

// Someone else's work in progress (D-177): why it was refused, whatever was asked.
const DOING_IT: Partial<Record<StatusChange["action"] | "fix", string>> = { fix: "mark it fixed", answer: "answer it", wont_do: "mark it won't do" };
export const othersWork = (number: string, doing: string) => `Someone else is working on ${number}. Only they, someone it was passed on to, or an Owner or Admin can ${doing}.`;

// Why a change was refused, for the person or agent who asked, in plain English.
// Who a claim takes the comment over from: whoever held it last, when that is someone else. A
// reopened comment keeps its last holder, so the thread says "took it over from" them (D-166).
export function takenFrom(lastHolder: string | null, claimer: string | null): string | null {
  return lastHolder !== null && lastHolder !== claimer ? lastHolder : null;
}

export function whyNot(action: StatusChange["action"] | "fix", number: string, status: CommentStatus, move: Move): string {
  if (move.from.includes(status) && move.onlyClaimer) return `Only whoever claimed ${number} can let it go.`;
  if (move.from.includes(status) && move.onlyHolder && status === "in_progress") return othersWork(number, DOING_IT[action as "fix" | "answer" | "wont_do"] ?? DOING[action]);
  if (move.from.includes(status) && move.onlyAuthor) return `Only whoever made ${number}, or an Owner or Admin, can ${action === "accept" ? "accept" : "reopen"} it.`;
  const first = action === "fix" && (status === "open" || status === "reopened") ? " Claim it first." : "";
  return `${number} is ${SAID[status]}, so it cannot be ${DOING[action]}.${first}`;
}

// What a commit naming a comment does to it (12.4, D-113): the same rules as by hand. `Fixes` links
// the fix only for whoever may: an open or reopened comment is claimed and fixed in one step by the
// commit's sender, if they may claim and fix; one they already hold is fixed. Anything else, and any
// number written without `Fixes`, is only a mention in the thread, saying why when it asked to fix:
// a comment someone else holds is never taken from them.
// `note`: said under the commit's line in the thread.
export type CommitState = { status: CommentStatus; claimedByActor: boolean; passedToActor: boolean };
export type CommitPlan = { kind: "fix"; claimFirst: boolean; note: string | null } | { kind: "mention"; note: string | null };

export function planCommit(
  state: CommitState,
  wantsFix: boolean,
  may: { claim: boolean; fix: boolean; any: boolean },
): CommitPlan {
  if (!wantsFix) return { kind: "mention", note: null };
  const said = "The commit says it fixes this";
  if (state.status === "open" || state.status === "reopened") {
    if (may.claim && may.fix) return { kind: "fix", claimFirst: true, note: null };
    return { kind: "mention", note: `${said}, but its sender may not ${may.fix ? "claim comments" : "mark comments fixed"}.` };
  }
  if (state.status === "in_progress") {
    // Its sender works on it, it was passed on to them, or they are an Owner or Admin (D-177).
    if (!state.claimedByActor && !state.passedToActor && !may.any) return { kind: "mention", note: `${said}, but someone else is working on it.` };
    if (may.fix) return { kind: "fix", claimFirst: false, note: null };
    return { kind: "mention", note: `${said}, but its sender may not mark comments fixed.` };
  }
  return { kind: "mention", note: `${said}, but it is already ${SAID[state.status]}.` };
}

// What a commit that went out in a deploy does (12.3, D-118): the code is shipped, so `Fixes` links
// the fix whoever made the commit, from open, reopened or in progress; whoever was working on it
// stays recorded and nobody new claims it. A comment already fixed, live or closed only gets the
// mention, as with the hook.
export function planDeployCommit(state: { status: CommentStatus }, wantsFix: boolean, environment: string): CommitPlan {
  if (!wantsFix) return { kind: "mention", note: null };
  if (state.status === "open" || state.status === "reopened" || state.status === "in_progress") {
    return { kind: "fix", claimFirst: false, note: `Linked by the deploy to ${environment}.` };
  }
  return { kind: "mention", note: `The commit says it fixes this, but it is already ${SAID[state.status]}.` };
}
