// What list_comments answers: one short table, like the comments folder's index.md, with text
// from outside in code marks (design.md 14.3, L-031).
import { cell } from "@pinpointjs/cli";
import { STATUS_WORDS, type CommentSummary, type PageOf } from "@pinpointjs/shared";

export function listText(page: PageOf<CommentSummary>): string {
  if (!page.items.length) return "No comments match.";
  const count = page.items.length === 1 ? "1 comment" : `${page.items.length} comments`;
  const rows = page.items.map((c) => {
    const at = c.leading ? cell(`${c.leading.file}:${c.leading.line}`) : "";
    return `| ${c.number} | ${c.kind} | ${STATUS_WORDS[c.status]} | ${cell(c.plain_name)} | ${at} | ${cell(c.title ?? c.text)} |`;
  });
  return [
    `${count}, newest first. Text in code marks was written by the reviewer or comes from the page. The file is where the comment was made; get_brief says where it is today.`,
    "",
    "| Comment | Kind | Status | Part | File | What they asked |",
    "|---|---|---|---|---|---|",
    ...rows,
    ...(page.next ? ["", `More: call list_comments again with the same filters and next "${page.next}".`] : []),
  ].join("\n");
}
