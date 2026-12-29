// The search line of the inbox (13.2, D-149, D-151) as a store's list filter. Words become the
// project's own words close to them; typed filters (status:, kind:, file:, page:, by:, #42) join
// the filters given beside the line, so both must hold.
import { closeWords, commentKindSchema, commentStatusSchema, foldWord, readSearch, type CommentKind, type CommentStatus } from "@pinpointjs/shared";
import type { CommentFilter, Store } from "../store/store";

export type SearchResult = { filter: CommentFilter } | { nothing: true } | { refused: string };

const both = <T>(given: T[] | undefined, typed: T[]): T[] | undefined =>
  typed.length === 0 ? given : given === undefined ? typed : given.filter((v) => typed.includes(v));

const one = (given: string | undefined, typed: string | undefined): string | undefined | null =>
  typed === undefined ? given : given === undefined || given === typed ? typed : null;

export async function searchFilter(store: Store, projectKey: string, filter: CommentFilter, line: string, me: string | null): Promise<SearchResult> {
  const q = readSearch(line);
  const status: CommentStatus[] = [];
  for (const value of q.status) {
    const known = commentStatusSchema.safeParse(value);
    if (!known.success) return { refused: `There is no status called "${value}". The statuses are ${commentStatusSchema.options.join(", ")}.` };
    status.push(known.data);
  }
  const kind: CommentKind[] = [];
  for (const value of q.kind) {
    const known = commentKindSchema.safeParse(value);
    if (!known.success) return { refused: `There is no kind called "${value}". The kinds are ${commentKindSchema.options.join(", ")}.` };
    kind.push(known.data);
  }
  if (q.page !== undefined && !q.page.startsWith("/")) return { refused: "A page in the search starts with /, as page:/products does." };
  const out: CommentFilter = { ...filter, status: both(filter.status, status), kind: both(filter.kind, kind) };
  if (out.status?.length === 0 || out.kind?.length === 0) return { nothing: true };
  const file = one(filter.file, q.file?.replace(/\/+$/, ""));
  const page = one(filter.page, q.page);
  if (file === null || page === null) return { nothing: true };
  out.file = file;
  out.page = page;
  if (q.number !== undefined) {
    if (filter.number !== undefined && filter.number !== q.number) return { nothing: true };
    out.number = q.number;
  }
  if (q.by !== undefined) {
    // by:me is whoever asks; otherwise the people whose name has a word starting with it.
    const wanted = foldWord(q.by);
    let ids: string[];
    if (wanted === "me") ids = me === null ? [] : [me];
    else {
      const authors = (await store.commentFacets(projectKey, { limit: 1 })).author;
      ids = authors.filter((a) => foldWord(a.name).split(/[^\p{L}\p{N}]+/u).some((w) => w !== "" && w.startsWith(wanted))).map((a) => a.id);
    }
    const author = both(filter.author, ids);
    if (author === undefined || author.length === 0) return { nothing: true };
    out.author = author;
  }
  if (q.words.length > 0) {
    const known = await store.projectWords(projectKey);
    out.words = q.words.map((word, i) => ({ word, close: closeWords(word, known, i === q.words.length - 1 && !q.lastIsWhole) }));
  }
  return { filter: out };
}
