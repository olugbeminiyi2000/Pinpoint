// What the person may do to the chosen comment (12.2, D-153): only the actions their role holds,
// and only those the comment's status allows, each with its key (D-149). The server checks again
// and says why in plain words when it refuses: someone else may have changed it a moment before.
import type { Permission } from "@pinpointjs/shared/account";
import { allowedActions, type ActionName } from "@pinpointjs/shared/rules";
import type { ChosenComment } from "@pinpointjs/shared/inbox";
import type { Standing } from "../home/project-facts";
import { STANDING_OF } from "./comment-words";

export type { ActionName };

export type Action = { name: ActionName; label: string; key: string; asks: "nothing" | "words" | "fix" | "pass"; look: "primary" | "secondary" | "danger" };

export const ACTIONS: Record<ActionName, Action> = {
  claim: { name: "claim", label: "Claim", key: "c", asks: "nothing", look: "primary" },
  unclaim: { name: "unclaim", label: "Let go", key: "l", asks: "nothing", look: "secondary" },
  fix: { name: "fix", label: "Mark fixed", key: "f", asks: "fix", look: "primary" },
  answer: { name: "answer", label: "Answer", key: "a", asks: "words", look: "primary" },
  accept: { name: "accept", label: "Accept", key: "e", asks: "nothing", look: "primary" },
  reopen: { name: "reopen", label: "Reopen", key: "o", asks: "words", look: "secondary" },
  pass: { name: "pass", label: "Pass on", key: "p", asks: "pass", look: "secondary" },
  wont_do: { name: "wont_do", label: "Won't do", key: "w", asks: "words", look: "danger" },
};

// The key that puts the keyboard in the reply box.
export const REPLY_KEY = "r";

// `me`: the person's name; a comment says who made and who holds it by name. Two people with one
// name could each see the other's "Let go" or "Accept": the server refuses those with its reason.
export function actionsFor(comment: Pick<ChosenComment, "status" | "kind" | "author" | "claimed_by"> & { passed_to?: { name: string } | null }, held: readonly Permission[], me: string): Action[] {
  // The rule itself is shared with the widget's pins (D-157).
  const facts = { status: comment.status, kind: comment.kind, madeByMe: comment.author.name === me, claimedByMe: comment.claimed_by?.name === me, passedToMe: comment.passed_to?.name === me };
  // Claiming a reopened comment someone else worked on last takes it over from them (D-166).
  const takesOver = comment.status === "reopened" && comment.claimed_by !== null && !facts.claimedByMe;
  return allowedActions(facts, held).map((name) => (name === "claim" && takesOver ? { ...ACTIONS.claim, label: "Take over" } : ACTIONS[name]));
}

// What the box asks for an action that needs words.
export const ASKS: Record<"answer" | "wont_do" | "reopen" | "pass", { title: string; label: string; hint: string; send: string }> = {
  answer: { title: "Answer the question", label: "The answer", hint: "The asker reads it, then accepts it or reopens the question.", send: "Send the answer" },
  wont_do: { title: "Won't do", label: "Why it will not be done", hint: "The person who made the comment reads it, and can reopen it.", send: "Mark won't do" },
  reopen: { title: "Reopen", label: "What is still not right", hint: "Whoever works on it next reads this first.", send: "Reopen" },
  pass: { title: "Pass on", label: "A note for them", hint: "They see your note in the comment's story. Its status, and who is working on it, stay as they are.", send: "Pass on" },
};

// Where each action takes a comment on the board: the column of the status it moves to (D-149).
// Passing on moves it nowhere.
export const MOVES_TO: Record<ActionName, Standing | null> = {
  claim: "in_progress",
  unclaim: "waiting",
  fix: "fixed",
  answer: "done",
  accept: "done",
  reopen: "waiting",
  wont_do: "done",
  pass: null,
};

// The actions that move a comment into another column: what dropping it there does. Two can lead
// to one column (an open question to Done: answer it, or won't do), and then the person chooses.
export function movesTo(comment: Parameters<typeof actionsFor>[0], column: Standing, held: readonly Permission[], me: string): Action[] {
  if (STANDING_OF[comment.status] === column) return [];
  return actionsFor(comment, held, me).filter((a) => MOVES_TO[a.name] === column);
}
