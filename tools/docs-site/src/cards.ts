import { marked, type Token } from "marked";

const isCardHeading = (token: Token): boolean =>
  token.type === "heading" && token.depth === 2 && /^L-\d+/.test(token.text);

export function learningCards(log: string): string {
  const taken: string[] = [];
  let inCard = false;
  for (const token of marked.lexer(log)) {
    if (token.type === "heading" && token.depth <= 2) inCard = isCardHeading(token);
    if (inCard) taken.push(token.raw);
  }
  return taken.join("").trim();
}
