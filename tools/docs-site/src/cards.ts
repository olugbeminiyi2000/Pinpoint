import { marked, type Token } from "marked";

// The learning cards out of learning-log.md: every "## L-..." card, without the log's own
// rules, template, index and question box. Read as markdown, not searched as text, so the
// "## L-000" inside the template's code fence is never taken for a card.

const isCardHeading = (token: Token): boolean =>
  token.type === "heading" && token.depth === 2 && /^L-\d+/.test(token.text);

export function learningCards(log: string): string {
  // Cards sit before and after the question box (newer ones are added at the end of the log), so
  // every stretch from a card heading to the next heading of its level or above is taken.
  const taken: string[] = [];
  let inCard = false;
  for (const token of marked.lexer(log)) {
    if (token.type === "heading" && token.depth <= 2) inCard = isCardHeading(token);
    if (inCard) taken.push(token.raw);
  }
  return taken.join("").trim();
}
