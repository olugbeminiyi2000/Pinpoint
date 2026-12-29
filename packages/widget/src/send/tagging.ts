// Tagging people with @ in the new-comment box (D-169): while an @ is being typed at the start of
// a word, the people whose name fits are offered; choosing one writes "@Their Name " in its place.
// At sending, a person counts as tagged only while "@Their Name" is still in the words, so taking a
// name out of the text takes the tag away too.
import type { PassTarget } from "./api-client";

// How far after an @ a name is still being typed: names have spaces, so it is not a single word.
const NAME_MOST = 40;

// The @ being typed just before the caret, and what follows it so far; null when there is none.
export function typingTag(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at === -1 || caret - at - 1 > NAME_MOST) return null;
  // Only at the start of the words or after a space, so an email address is not taken for a tag.
  if (at > 0 && !/\s/.test(before[at - 1]!)) return null;
  const query = before.slice(at + 1);
  if (/[\n@]/.test(query) || /\s\s/.test(query)) return null;
  return { start: at, query };
}

// The people a tag being typed fits: any word of the name starting with what was typed, case not
// minding; at most six, in the list's order.
export function fitting(people: readonly PassTarget[], query: string): PassTarget[] {
  const q = query.trim().toLowerCase();
  const fits = people.filter((p) => {
    const name = p.name.toLowerCase();
    return q === "" || name.startsWith(q) || name.split(/\s+/).some((word) => word.startsWith(q));
  });
  return fits.slice(0, 6);
}

// The words with the tag being typed replaced by the chosen name, and where the caret goes after it.
export function putTag(text: string, tag: { start: number }, caret: number, name: string): { text: string; caret: number } {
  const put = `@${name} `;
  return { text: text.slice(0, tag.start) + put + text.slice(caret), caret: tag.start + put.length };
}

// Who of those chosen (each once in the list) is still named in the words.
export function taggedIn(text: string, chosen: readonly PassTarget[]): string[] {
  return chosen.filter((p) => text.includes(`@${p.name}`)).map((p) => p.id);
}
