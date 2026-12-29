// A comment's status in plain words, as the brief, the comments folder, the MCP server and the
// saved pages say it (design.md 12.1). One list, so every place says the same.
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
