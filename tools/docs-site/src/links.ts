export function anchorId(docId: string, headingSlug: string): string {
  return `${docId}--${headingSlug}`;
}

export type LinkTarget =
  | { kind: "page"; href: string }
  | { kind: "outside"; href: string }
  | { kind: "repo"; path: string };

export function resolveLink(href: string, currentDoc: string, docs: ReadonlyMap<string, string>): LinkTarget {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return { kind: "outside", href };
  const hashAt = href.indexOf("#");
  const file = hashAt === -1 ? href : href.slice(0, hashAt);
  const fragment = hashAt === -1 ? "" : href.slice(hashAt + 1);
  const docId = file === "" ? currentDoc : docs.get(normalise(file));
  if (docId === undefined) return { kind: "repo", path: file };
  return { kind: "page", href: fragment ? `#${anchorId(docId, fragment)}` : `#${docId}` };
}

function normalise(file: string): string {
  return file.replace(/^\.\//, "");
}
