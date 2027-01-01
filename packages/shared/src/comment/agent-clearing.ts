// Cleared for agents (D-220). A reviewer's words reach a coding agent through its brief, so whoever
// comments on the app writes part of what the agent reads. A developer reads the comment first and
// clears it; until then an agent sees that it is waiting, never what it says. A comment made by
// someone who may mark fixes is cleared as it is made, as they are the one who would clear it.
import type { Comment, CommentSummary, ThreadEvent } from "./comment-schemas";

// What an agent reads in place of the comment's words while it waits.
export const WAITING_FOR_CLEARING = "Waiting for a developer to clear this comment for agents.";

// Whether a developer has cleared it: any "cleared" line in its thread.
export function isClearedForAgents(comment: { thread: readonly ThreadEvent[] }): boolean {
  return comment.thread.some((e) => e.type === "cleared");
}

// Why an agent may not read or work on it yet, and what to do, in plain English.
export function notClearedReason(number: string): string {
  return `${number} is waiting for a developer to clear it for agents. Ask a developer to read it in the inbox and press Clear for agents, then try again.`;
}

// The comment as an agent may see it before it is cleared: where it is and its status stay, so the
// agent can say which comment waits; everything a reviewer wrote or added is left out.
export function hiddenFromAgents(comment: Comment): Comment {
  if (isClearedForAgents(comment)) return comment;
  return {
    ...comment,
    title: null,
    text: WAITING_FOR_CLEARING,
    requests: [],
    errors: [],
    steps: [],
    pictures: [],
    extras: [],
    thread: comment.thread.map((e) => ({ ...e, text: null })),
  };
}

// A line of a list, as an agent may see it: the words are left out until the comment is cleared.
// A summary has no thread, so whether it is cleared is passed in.
export function summaryForAgents<S extends Pick<CommentSummary, "title" | "text">>(summary: S, cleared: boolean): S {
  return cleared ? summary : { ...summary, title: null, text: WAITING_FOR_CLEARING };
}
