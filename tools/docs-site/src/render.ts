import { Marked, type Token, type TokensList } from "marked";
import { anchorId, resolveLink } from "./links";
import { makeSlugger, plainHeading } from "./slug";

export type Heading = { id: string; text: string; depth: number };
export type Rendered = { html: string; headings: Heading[] };

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderDoc(
  markdown: string,
  docId: string,
  docs: ReadonlyMap<string, string>,
  skip: (token: Token) => boolean = () => false,
): Rendered {
  const headings: Heading[] = [];
  const nextSlug = makeSlugger();
  const marked = new Marked();
  marked.use({
    renderer: {
      heading({ tokens, depth, text }) {
        const id = anchorId(docId, nextSlug(text));
        headings.push({ id, text: plainHeading(text), depth });
        return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
      },
      link({ href, tokens }) {
        const inner = this.parser.parseInline(tokens);
        const target = resolveLink(href, docId, docs);
        if (target.kind === "page") return `<a href="${escapeHtml(target.href)}">${inner}</a>`;
        if (target.kind === "outside") return `<a href="${escapeHtml(target.href)}" rel="noopener">${inner}</a>`;
        return `<span class="ref" tabindex="0" data-hint="In the repository: ${escapeHtml(target.path)}">${inner}</span>`;
      },
      code({ text, lang }) {
        const label = lang ? `<span class="lang">${escapeHtml(lang)}</span>` : "";
        return `<div class="code">${label}<button type="button" class="copy">Copy</button><pre><code>${escapeHtml(text)}</code></pre></div>\n`;
      },
    },
  });
  const tokens = marked.lexer(markdown);
  const kept = tokens.filter((token) => !skip(token)) as TokensList;
  kept.links = tokens.links;
  const html = marked
    .parser(kept)
    .replace(/<table>/g, '<div class="scroll"><table>')
    .replace(/<\/table>/g, "</table></div>");
  return { html, headings };
}
