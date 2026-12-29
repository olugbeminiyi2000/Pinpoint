// Checking a line against what the comment says is there: a place records its tag ("p",
// "FigureCard"), so today's line should still open that tag (D-082). When it does not, the nearest
// line that does is looked for, a few lines either way.
//
// Why both a diff and a check: a local comment's lines are the working copy's when it was made,
// which may already hold changes the commit does not (design.md 15). A diff from the commit then
// moves the line by changes it already had. The check finds the tag where it really is.

export const LOOK_AROUND = 40; // lines either way

// The tag opening on a line: "<p", "<FigureCard" or "<Card.Title", followed by a space, ">", "/"
// or the end of the line (props on the next lines).
function opens(line: string, tag: string): boolean {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`<${escaped}(?=[\\s>/]|$)`).test(line);
}

// Whether a line opens a component ("<StockRow", "<Card.Title"): what a place where a part is used
// looks like (D-188).
export function opensComponent(line: string | undefined): boolean {
  return line !== undefined && /<[A-Z][\w.]*(?=[\s>/]|$)/.test(line);
}

// The line number (from 1) nearest to `around` whose text opens the tag (or any of the tags),
// or null.
export function nearestTag(lines: readonly string[], tag: string | readonly string[], around: number, reach = LOOK_AROUND): number | null {
  const tags = typeof tag === "string" ? [tag] : tag;
  for (let step = 0; step <= reach; step++) {
    for (const n of step === 0 ? [around] : [around - step, around + step]) {
      if (n >= 1 && n <= lines.length && tags.some((t) => opens(lines[n - 1]!, t))) return n;
    }
  }
  return null;
}
