import type { PassTarget } from "./api-client";

const NAME_MOST = 40;

export function typingTag(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at === -1 || caret - at - 1 > NAME_MOST) return null;
  if (at > 0 && !/\s/.test(before[at - 1]!)) return null;
  const query = before.slice(at + 1);
  if (/[\n@]/.test(query) || /\s\s/.test(query)) return null;
  return { start: at, query };
}

export function fitting(people: readonly PassTarget[], query: string): PassTarget[] {
  const q = query.trim().toLowerCase();
  const fits = people.filter((p) => {
    const name = p.name.toLowerCase();
    return q === "" || name.startsWith(q) || name.split(/\s+/).some((word) => word.startsWith(q));
  });
  return fits.slice(0, 6);
}

export function putTag(text: string, tag: { start: number }, caret: number, name: string): { text: string; caret: number } {
  const put = `@${name} `;
  return { text: text.slice(0, tag.start) + put + text.slice(caret), caret: tag.start + put.length };
}

export function taggedIn(text: string, chosen: readonly PassTarget[]): string[] {
  return chosen.filter((p) => text.includes(`@${p.name}`)).map((p) => p.id);
}
