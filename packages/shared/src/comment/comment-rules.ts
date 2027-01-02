import type { Permission } from "../account/account-schemas";
import type { CommentKind, CommentStatus } from "./comment-schemas";

export { STATUS_WORDS } from "./status-words";

export type ActionName = "claim" | "unclaim" | "fix" | "answer" | "wont_do" | "accept" | "reopen" | "pass";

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

export type ActionFacts = { status: CommentStatus; kind: CommentKind; madeByMe: boolean; claimedByMe: boolean; passedToMe: boolean };

export function allowedActions(c: ActionFacts, held: readonly Permission[]): ActionName[] {
  const has = (p: Permission) => held.includes(p);
  const s = c.status;
  const checks = (has("accept") || has("accept_own")) && (c.madeByMe || (has("accept") && has("release_any")));
  const othersWork = s === "in_progress" && !c.claimedByMe && !c.passedToMe && !has("release_any");
  const out: ActionName[] = [];
  if (has("claim") && (s === "open" || s === "reopened")) out.push("claim");
  if (has("fix") && s === "in_progress" && !othersWork) out.push("fix");
  if (has("answer") && c.kind === "question" && STILL_OPEN.includes(s) && !othersWork) out.push("answer");
  if (checks && (s === "fixed" || s === "live" || s === "answered")) out.push("accept");
  if (checks && (s === "fixed" || s === "live" || s === "answered" || s === "wont_do")) out.push("reopen");
  if (s === "in_progress" && (has("release_any") || (has("claim") && c.claimedByMe))) out.push("unclaim");
  if (has("pass_on") && s !== "accepted" && s !== "wont_do" && !othersWork) out.push("pass");
  if (has("wont_do") && STILL_OPEN.includes(s) && !othersWork) out.push("wont_do");
  return out;
}

export const PINS_MOST = 200;
