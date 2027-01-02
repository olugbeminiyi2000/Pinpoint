import type { CommentStatus } from "./comment-schemas";

export const STATUS_WORDS: Record<CommentStatus, string> = {
  open: "open",
  in_progress: "in progress",
  fixed: "fixed",
  live: "fixed and live",
  accepted: "accepted",
  reopened: "reopened",
  answered: "answered",
  wont_do: "won't do",
};
