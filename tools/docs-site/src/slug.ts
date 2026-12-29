// Heading anchors that match the ones GitHub makes, so a link written in the markdown
// (such as learning-log.md#l-002-what-a-build-does-to-code-minifying) also works on the page.

// The text a reader sees in a heading: markdown marks and link targets removed.
export function plainHeading(markdown: string): string {
  return markdown
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[`*_~]/g, "")
    .trim();
}

// GitHub's rule: lower case, drop everything but letters, digits, spaces, hyphens and
// underscores, then turn each space into a hyphen.
export function slug(text: string): string {
  return plainHeading(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

// One per document: a repeated heading gets -1, -2 ... as on GitHub.
export function makeSlugger(): (text: string) => string {
  const seen = new Map<string, number>();
  return (text) => {
    const base = slug(text);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  };
}
