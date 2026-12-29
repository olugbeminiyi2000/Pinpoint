// What a person may do to a comment, and where each status stands, with no zod: the widget's pins
// (D-112, D-157) and the inbox (D-153) import it from "@pinpointjs/shared/rules", so a pin offers what
// the inbox offers. The server checks every action again and says why when it refuses.
import type { Permission } from "../account/account-schemas";
import type { CommentKind, CommentStatus } from "./comment-schemas";

export { STATUS_WORDS } from "./status-words";

export type ActionName = "claim" | "unclaim" | "fix" | "answer" | "wont_do" | "accept" | "reopen" | "pass";

// The four places a comment can stand, in the order work moves them (D-099).
export type Standing = "waiting" | "in_progress" | "fixed" | "done";
export const STANDING_OF: Record<CommentStatus, Standing> = {
  open: "waiting",
  reopened: "waiting",
  in_progress: "in_progress",
  fixed: "fixed",
  live: "fixed",
  accepted: "done",
  answered: "done",
  wont_do: "done",
};

const STILL_OPEN: readonly CommentStatus[] = ["open", "in_progress", "reopened"];

// What is known about the comment and the person: whether they made it, whether they hold it, and
// whether it was passed on to them.
export type ActionFacts = { status: CommentStatus; kind: CommentKind; madeByMe: boolean; claimedByMe: boolean; passedToMe: boolean };

// The actions the person's role holds and the comment's status allows, in the order they are shown.
export function allowedActions(c: ActionFacts, held: readonly Permission[]): ActionName[] {
  const has = (p: Permission) => held.includes(p);
  const s = c.status;
  // Accepting and reopening (D-153, D-182): the comment's author, if their role may accept, or an
  // Owner or Admin (`accept` with `release_any`). Whoever fixed or answered it never checks their
  // own work on someone else's comment.
  const checks = (has("accept") || has("accept_own")) && (c.madeByMe || (has("accept") && has("release_any")));
  // Someone else's work in progress (D-177): only whoever works on it, whoever it was passed on to,
  // or an Owner or Admin (`release_any`) moves it on: marks it fixed, answers it, marks it won't do
  // or passes it on. Anyone may still reply. Open, reopened and fixed comments are anyone's.
  const othersWork = s === "in_progress" && !c.claimedByMe && !c.passedToMe && !has("release_any");
  const out: ActionName[] = [];
  if (has("claim") && (s === "open" || s === "reopened")) out.push("claim");
  if (has("fix") && s === "in_progress" && !othersWork) out.push("fix");
  if (has("answer") && c.kind === "question" && STILL_OPEN.includes(s) && !othersWork) out.push("answer");
  if (checks && (s === "fixed" || s === "live" || s === "answered")) out.push("accept");
  if (checks && (s === "fixed" || s === "live" || s === "answered" || s === "wont_do")) out.push("reopen");
  if (s === "in_progress" && (has("release_any") || (has("claim") && c.claimedByMe))) out.push("unclaim");
  // Passing on (D-155) leaves the status and the claim alone; only a closed comment cannot be.
  if (has("pass_on") && s !== "accepted" && s !== "wont_do" && !othersWork) out.push("pass");
  if (has("wont_do") && STILL_OPEN.includes(s) && !othersWork) out.push("wont_do");
  return out;
}

// The most pins one page shows, newest first (D-157): more than this on one page is a list's work,
// and the inbox's page filter has them all.
export const PINS_MOST = 200;
