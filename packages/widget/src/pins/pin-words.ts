// What the pins and their panel say (6.6, D-157), in the inbox's words: a comment's status, its
// thread's lines, how long ago, and the four ways to narrow the pins.
import type { Pin, ThreadEvent } from "@pinpointjs/shared";
import { STANDING_OF, STATUS_WORDS, type ActionName, type Standing } from "@pinpointjs/shared/rules";

export const statusWords = (status: Pin["status"]): string => STATUS_WORDS[status].charAt(0).toUpperCase() + STATUS_WORDS[status].slice(1);

// The pin's number: the part after the project's key ("SAMPLE-12" is 12).
export const pinNumber = (number: string): string => number.slice(number.lastIndexOf("-") + 1);

export const ACTION_WORDS: Record<ActionName, string> = {
  claim: "Claim",
  unclaim: "Let go",
  fix: "Mark fixed",
  answer: "Answer",
  accept: "Accept",
  reopen: "Reopen",
  pass: "Pass on",
  wont_do: "Won't do",
};

// What an action that needs words asks for.
export const ASKS: Partial<Record<ActionName, { label: string; send: string }>> = {
  answer: { label: "The answer", send: "Send the answer" },
  wont_do: { label: "Why it will not be done", send: "Mark won't do" },
  reopen: { label: "What is still not right", send: "Reopen" },
  pass: { label: "A note for them", send: "Pass on" },
  fix: { label: "What was changed", send: "Mark fixed" },
};

// What someone wrote is a message; everything else happened without words (D-178, D-179).
export const isMessage = (e: ThreadEvent): boolean => e.type !== "extra_added" && (e.text ?? "").trim() !== "";

export function threadWords(e: ThreadEvent): string {
  const who = e.by?.name ?? "Pinpoint";
  const commit = (e.commit ?? "").slice(0, 7);
  switch (e.type) {
    case "created":
      return `${who} made it`;
    case "reply":
      return `${who} replied`;
    case "claimed":
      return e.to ? `${who} took it over from ${e.to.name}` : `${who} claimed it`;
    case "fix_linked":
      return commit ? `${who} marked it fixed in ${commit}` : `${who} marked it fixed, with no commit linked`;
    case "fix_live":
      return `The fix went live${commit ? ` in the deploy of ${commit}` : ""}`;
    case "passed":
      // With no note, it was said as the comment was made (D-169).
      return e.text ? `${who} passed it on to ${e.to?.name ?? "someone"}` : `${who} made it for ${e.to?.name ?? "someone"}`;
    case "tagged":
      return `${who} tagged ${e.to?.name ?? "someone"}`;
    case "commit_mentioned":
      return `${who} mentioned it in commit ${commit}`;
    case "cleared":
      return `${who} cleared it for agents`;
    case "extra_added":
      return e.text ? `${who} added a link` : `${who} added an image`;
    case "status":
      if (e.from_status === "in_progress" && e.to_status === "open") return `${who} let it go; it is open again`;
      // A move said as what the person did, the way it reads in the thread (D-179).
      if (e.to_status === "reopened" || e.to_status === "accepted" || e.to_status === "answered") return `${who} ${STATUS_WORDS[e.to_status]} it`;
      return `${who} marked it ${e.to_status ? STATUS_WORDS[e.to_status] : "changed"}`;
  }
}

// "just now", "5 min ago", "3 h ago", "2 days ago", then the date.
export function timeAgo(at: string, now = Date.now()): string {
  const s = Math.max(0, (now - Date.parse(at)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)} day${s < 2 * 86_400 ? "" : "s"} ago`;
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

// The four ways to narrow the pins (D-112). Done ones are left out unless asked for (D-157).
export type PinFilter = "all" | "mine" | "waiting" | "check";
export const FILTER_WORDS: Record<PinFilter, string> = { all: "All", mine: "Mine", waiting: "Waiting", check: "To check" };
export const FILTER_HINTS: Record<PinFilter, string> = {
  all: "Every comment on this page",
  mine: "Made by you, being worked on by you, or passed on to you",
  waiting: "Waiting for someone to take them on",
  check: "Fixed, and waiting for a check",
};

const standing = (pin: Pin): Standing => STANDING_OF[pin.status];

export function passes(pin: Pin, filter: PinFilter, withDone: boolean): boolean {
  if (standing(pin) === "done" && !withDone) return false;
  if (filter === "mine") return pin.mine.made || pin.mine.claimed || pin.mine.passed || pin.mine.tagged;
  if (filter === "waiting") return standing(pin) === "waiting";
  if (filter === "check") return standing(pin) === "fixed";
  return true;
}

export { STANDING_OF, type Standing };
