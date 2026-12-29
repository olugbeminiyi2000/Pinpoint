// Which page of the app a comment was made on (design.md 13.1, D-077, D-150): addresses that are one
// page with different values are one group, so the inbox lists "/products/*" once with its count,
// not every product. Worked out by the server when a comment is made, and again for all of a
// project's comments when its page names change, so the group is a plain stored value every store
// filters and counts the same way.
//
// Two rules, in order:
// 1. The project's page names (its settings): the first pattern the path fits gives the group, which
//    is the pattern's name. Two patterns with one name join their pages into one group.
// 2. Otherwise the path itself, with every part that looks like a value folded to "*": numbers,
//    dates, UUIDs, long hexadecimal ids, and codes holding two digits or more ("ord_8f3k2l9x").
//    Words stay: "/blog/my-first-post" is its own page until a pattern says "/blog/*".
// Written with zod's small edition, as the settings schemas the inbox reads (account-schemas.ts).
import * as z from "zod/mini";

export const PAGE_NAMES_MAX = 50;
// The longest group kept: a very long address is cut, so its group fits the stores' index.
export const PAGE_GROUP_MAX = 400;

// A pattern is a path whose parts may be "*" (any one part) or, last, "**" (the rest, none or more).
export const pagePatternSchema = z.string().check(
  z.trim(),
  z.minLength(1, "write a page, such as /products/*"),
  z.maxLength(200, "use at most 200 characters"),
  z.regex(/^\/[^?#\s]*$/, "a page starts with / and has no ? # or spaces, such as /products/*"),
  z.refine((pattern) => !pattern.split("/").slice(1, -1).includes("**"), "** can only be the last part, as in /docs/**"),
);

export const pageNameSchema = z.strictObject({
  pattern: pagePatternSchema,
  name: z.string().check(z.trim(), z.minLength(1, "give the page a name"), z.maxLength(100, "use at most 100 characters")),
});
export type PageName = z.infer<typeof pageNameSchema>;

export const pageNamesSchema = z.array(pageNameSchema).check(
  z.maxLength(PAGE_NAMES_MAX, `name at most ${PAGE_NAMES_MAX} pages`),
  z.refine((names) => new Set(names.map((n) => n.pattern)).size === names.length, "each page pattern once"),
);

// The path's parts, without its query, its hash and a slash at the end: "/a/b/" and "/a/b?x=1" are "/a/b".
function partsOf(path: string): string[] {
  const bare = path.split(/[?#]/, 1)[0] ?? "";
  return bare.split("/").filter((part) => part !== "");
}

const VALUE_PARTS = [
  /^\d+$/, // 123
  /^\d{4}-\d{2}(-\d{2})?$/, // 2026-12 or 2026-12-26
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, // a UUID
  /^[0-9a-f]{12,}$/i, // a long hexadecimal id (a MongoDB id has 24)
  /^(?=(?:[^0-9]*[0-9]){2})[A-Za-z0-9_~.-]{6,}$/, // a code with two digits or more: ord_8f3k2l9x
];

export const looksLikeValue = (part: string): boolean => VALUE_PARTS.some((rule) => rule.test(part));

export function fitsPattern(path: string, pattern: string): boolean {
  const parts = partsOf(path);
  const wanted = partsOf(pattern);
  for (let i = 0; i < wanted.length; i++) {
    if (wanted[i] === "**") return true;
    if (i >= parts.length) return false;
    if (wanted[i] !== "*" && wanted[i] !== parts[i]) return false;
  }
  return parts.length === wanted.length;
}

// The group a page's path is in: a page name, or the path with its values folded.
export function pageGroupOf(path: string, names: readonly PageName[] = []): string {
  const named = names.find((n) => fitsPattern(path, n.pattern));
  if (named) return named.name;
  const parts = partsOf(path).map((part) => {
    let plain = part;
    try {
      plain = decodeURIComponent(part);
    } catch {
      // A broken % sequence stays as it was.
    }
    return looksLikeValue(plain) ? "*" : part;
  });
  return `/${parts.join("/")}`.slice(0, PAGE_GROUP_MAX);
}

// A group made by a page name, not by folding: its label is the name itself.
export const isNamedGroup = (group: string): boolean => !group.startsWith("/");
