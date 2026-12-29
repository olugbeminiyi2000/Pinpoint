// What a comment is found by (13.2, D-149, D-151): its words, each with the weight of the best place
// it was found in. The store keeps them in Pinpoint's own word index (comment_word), so a search is
// a lookup of plain words that every store runs the same way. A word found in a better place counts
// for more when the results are ranked.
import { wordsOf, type CodeLocation } from "@pinpointjs/shared";

export const WEIGHT = { title: 4, text: 3, plainName: 2, other: 1 } as const;

export type WeightedWord = { word: string; weight: number };

// The comment as it is made: title, text, the chosen part's plain name, its page, and its files.
export function commentWords(input: { title: string | null; text: string; plainName: string; pagePath: string; codeLocation: CodeLocation }): WeightedWord[] {
  const best = new Map<string, number>();
  const add = (text: string | null | undefined, weight: number) => {
    for (const word of wordsOf(text ?? "")) best.set(word, Math.max(best.get(word) ?? 0, weight));
  };
  add(input.title, WEIGHT.title);
  add(input.text, WEIGHT.text);
  add(input.plainName, WEIGHT.plainName);
  add(input.pagePath.split(/[?#]/, 1)[0], WEIGHT.other);
  for (const file of filesOf(input.codeLocation)) add(file, WEIGHT.other);
  return [...best].map(([word, weight]) => ({ word, weight }));
}

// A line added to its thread later (a reply, an answer, a reason, a fix's note), or files learned
// when its build arrives: words the comment did not have yet, at the lowest weight.
export const laterWords = (text: string): WeightedWord[] => wordsOf(text).map((word) => ({ word, weight: WEIGHT.other }));

// The files of a comment's places in the code, the file's ending left out ("tsx" says nothing).
export function filesOf(location: CodeLocation): string[] {
  const files = [location.leading?.file, location.drawn_at?.file, ...location.used_at.map((place) => place.file)];
  return [...new Set(files.filter((f): f is string => typeof f === "string").map((f) => f.replace(/\.[a-z0-9]+$/i, "")))];
}
