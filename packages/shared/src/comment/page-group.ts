import * as z from "zod/mini";

export const PAGE_NAMES_MAX = 50;
export const PAGE_GROUP_MAX = 400;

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

function partsOf(path: string): string[] {
  const bare = path.split(/[?#]/, 1)[0] ?? "";
  return bare.split("/").filter((part) => part !== "");
}

const VALUE_PARTS = [
  /^\d+$/,
  /^\d{4}-\d{2}(-\d{2})?$/,
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  /^[0-9a-f]{12,}$/i,
  /^(?=(?:[^0-9]*[0-9]){2})[A-Za-z0-9_~.-]{6,}$/,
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

export function pageGroupOf(path: string, names: readonly PageName[] = []): string {
  const named = names.find((n) => fitsPattern(path, n.pattern));
  if (named) return named.name;
  const parts = partsOf(path).map((part) => {
    let plain: string;
    try {
      plain = decodeURIComponent(part);
    } catch {
      plain = part;
    }
    return looksLikeValue(plain) ? "*" : part;
  });
  return `/${parts.join("/")}`.slice(0, PAGE_GROUP_MAX);
}

export const isNamedGroup = (group: string): boolean => !group.startsWith("/");
