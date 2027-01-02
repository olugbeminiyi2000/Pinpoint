import type { Comment, CommentSummary, ThreadEvent } from "./comment-schemas";

export const WAITING_FOR_CLEARING = "Waiting for a developer to clear this comment for agents.";

export function isClearedForAgents(comment: { thread: readonly ThreadEvent[] }): boolean {
  return comment.thread.some((e) => e.type === "cleared");
}

export function notClearedReason(number: string): string {
  return `${number} is waiting for a developer to clear it for agents. Ask a developer to read it in the inbox and press Clear for agents, then try again.`;
}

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

export function summaryForAgents<S extends Pick<CommentSummary, "title" | "text">>(summary: S, cleared: boolean): S {
  return cleared ? summary : { ...summary, title: null, text: WAITING_FOR_CLEARING };
}
