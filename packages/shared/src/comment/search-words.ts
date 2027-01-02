export const WORD_MAX = 40;

const STOP_WORDS = new Set(
  "a an and are as at be but by for from has have i if in into is it its of on or so that the this to was were will with".split(" "),
);

export function foldWord(word: string): string {
  return word.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

const vowel = /[aeiouy]/;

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

export function wordsOf(text: string): string[] {
  const found = new Set<string>();
  for (const raw of foldWord(text).split(/[^\p{L}\p{N}]+/u)) {
    if (raw === "" || raw.length > WORD_MAX || STOP_WORDS.has(raw)) continue;
    found.add(stemWord(raw));
  }
  return [...found];
}

export type SearchQuery = {
  words: string[];
  lastIsWhole: boolean;
  status: string[];
  kind: string[];
  file: string | undefined;
  page: string | undefined;
  by: string | undefined;
  number: number | undefined;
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
  if (free.length === 0 || !line.trim().endsWith(free[free.length - 1]!)) query.lastIsWhole = true;
  return query;
}

export const typosAllowed = (length: number): number => (length < 4 ? 0 : length < 8 ? 1 : 2);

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
