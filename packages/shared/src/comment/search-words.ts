// Search (design.md 13.2, D-149, M4 step 2): how text becomes the words Pinpoint's own index keeps,
// and how what a person types in the search box is read. The same rules run on the comment when it
// is kept and on the words searched for, so both meet in the same form whatever the database.
//
// A word is folded to small letters without accents ("Résumé" is "resume") and cut to a stem, so
// "budgets", "budgeting" and "budgeted" are all "budget". The stem is a light one (plurals, -ing,
// -ed): it never needs to be a real word, only the same for every form of one.
//
// A typo is found against the project's own words (`closeWords`): one letter wrong, missing, added or
// two swapped, in a word of 4 to 7 letters; two in a longer word; none in a shorter one, where one
// letter changes the word ("cat" and "car"). The last word typed may also be the start of a word,
// since the person may still be typing it.

export const WORD_MAX = 40;

// Words too common to tell comments apart. Left out of the index and of a search.
const STOP_WORDS = new Set(
  "a an and are as at be but by for from has have i if in into is it its of on or so that the this to was were will with".split(" "),
);

// Small letters, accents taken off.
export function foldWord(word: string): string {
  return word.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

const vowel = /[aeiouy]/;

// The light stem: plurals, then -ing and -ed, keeping a stem of three letters or more with a vowel.
export function stemWord(folded: string): string {
  let w = folded;
  if (w.length <= 3 || /\d/.test(w)) return w;
  if (w.endsWith("ies") && w.length > 4) w = `${w.slice(0, -3)}y`;
  else if (w.endsWith("sses")) w = w.slice(0, -2);
  else if (w.endsWith("s") && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  for (const ending of ["ing", "ed"]) {
    const base = w.slice(0, -ending.length);
    if (w.endsWith(ending) && base.length >= 3 && vowel.test(base)) {
      w = /([b-df-hj-np-tv-z])\1$/.test(base) && !/(ll|ss|zz)$/.test(base) ? base.slice(0, -1) : base;
      break;
    }
  }
  return w;
}

// Every word of a text, folded and stemmed, once each, in the order first met. Letters and digits
// make words; anything else parts them, so a file path's parts are words too.
export function wordsOf(text: string): string[] {
  const found = new Set<string>();
  for (const raw of foldWord(text).split(/[^\p{L}\p{N}]+/u)) {
    if (raw === "" || raw.length > WORD_MAX || STOP_WORDS.has(raw)) continue;
    found.add(stemWord(raw));
  }
  return [...found];
}

// What a search box line asks for (13.2): words, and filters typed with them.
export type SearchQuery = {
  words: string[]; // folded and stemmed
  lastIsWhole: boolean; // false while the last word may still be being typed
  status: string[];
  kind: string[];
  file: string | undefined;
  page: string | undefined;
  by: string | undefined;
  number: number | undefined; // #42 or SAMPLE-42
};

const FILTERS = ["status", "kind", "file", "page", "by"] as const;

export function readSearch(line: string): SearchQuery {
  const query: SearchQuery = { words: [], lastIsWhole: /\s$/.test(line), status: [], kind: [], file: undefined, page: undefined, by: undefined, number: undefined };
  const free: string[] = [];
  for (const part of line.trim().split(/\s+/)) {
    if (part === "") continue;
    const typed = /^([a-z]+):(.+)$/i.exec(part);
    const name = typed?.[1]?.toLowerCase();
    const filter = FILTERS.find((f) => f === name);
    if (typed && filter) {
      const value = typed[2]!;
      if (filter === "status" || filter === "kind") query[filter].push(...value.split(",").map((v) => v.toLowerCase().replace(/[\s-]/g, "_")).filter(Boolean));
      else query[filter] = value;
      continue;
    }
    const number = /^(?:#|[A-Z0-9][A-Z0-9-]*-)([1-9][0-9]{0,9})$/i.exec(part);
    if (number) {
      query.number = Number(number[1]);
      continue;
    }
    free.push(part);
  }
  query.words = wordsOf(free.join(" "));
  // A typed filter ends with the word before it: only a last free word can still be growing.
  if (free.length === 0 || !line.trim().endsWith(free[free.length - 1]!)) query.lastIsWhole = true;
  return query;
}

// How many letters may be wrong in a word of this length.
export const typosAllowed = (length: number): number => (length < 4 ? 0 : length < 8 ? 1 : 2);

// The fewest one-letter changes (a letter changed, added, taken away, or two next to each other
// swapped) from a to b; more than `most` is answered as most + 1 without working it out further.
export function editDistance(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let before = new Array<number>(b.length + 1).fill(0);
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = new Array<number>(b.length + 1).fill(0);
    next[0] = i;
    let least = next[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2]! + 1);
      next[j] = d;
      least = Math.min(least, d);
    }
    if (least > most) return most + 1;
    before = row;
    row = next;
  }
  return row[b.length]!;
}

export const CLOSE_WORDS_MAX = 30;

// The project's words a searched word may mean: itself, words a typo away, and, when it may still
// be being typed, words it starts. Closest first, at most CLOSE_WORDS_MAX.
export function closeWords(word: string, known: Iterable<string>, mayGrow: boolean): string[] {
  const most = typosAllowed(word.length);
  const found: { w: string; d: number }[] = [];
  for (const w of known) {
    if (w === word) found.push({ w, d: -1 });
    else if (mayGrow && word.length >= 2 && w.startsWith(word)) found.push({ w, d: 0 });
    else if (most > 0) {
      const d = editDistance(word, w, most);
      if (d <= most) found.push({ w, d });
    }
  }
  found.sort((x, y) => x.d - y.d || x.w.length - y.w.length || (x.w < y.w ? -1 : 1));
  const words = found.slice(0, CLOSE_WORDS_MAX).map((f) => f.w);
  return words.includes(word) ? words : [word, ...words].slice(0, CLOSE_WORDS_MAX);
}
