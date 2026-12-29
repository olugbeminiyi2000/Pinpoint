// The markdown pages link to each other as files (01-build-plugin.md#step), but on the web
// page every document is a section of one page. This turns each link into the matching place
// on the page, keeps outside links, and marks links to repo files that are not on the page.

// Every anchor on the page is "<document id>--<heading slug>", so two documents can both
// have a heading "1. What it does" without clashing.
export function anchorId(docId: string, headingSlug: string): string {
  return `${docId}--${headingSlug}`;
}

export type LinkTarget =
  | { kind: "page"; href: string } // a place on this page
  | { kind: "outside"; href: string } // another website
  | { kind: "repo"; path: string }; // a file in the repo that is not on the page

// `docs` maps a file name as written from inside docs/ ("README.md", "../learning-log.md")
// to the id of its section on the page.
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
