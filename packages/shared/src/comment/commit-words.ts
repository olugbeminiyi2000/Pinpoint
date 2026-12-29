// What a commit message says about comments (design.md 12.4, D-091, D-113): `Fixes SAMPLE-12`
// (also Fixed or Fix, any case; several numbers: `Fixes SAMPLE-12, SAMPLE-14 and SAMPLE-15`) asks to
// link the commit as the fix; any other number written in it is only a mention. Read the same way by
// the git hook, which sends nothing for a message without a number, and by the server.

// A comment number as people write it: the project key in capitals, a dash and the number.
const NUMBER = "[A-Z0-9][A-Z0-9-]{0,31}-[1-9][0-9]{0,9}";
// Numbers stand alone: not inside a longer word or number ("XSAMPLE-12", "SAMPLE-123x").
const ALONE = (inner: string) => `(?<![A-Za-z0-9-])${inner}(?![A-Za-z0-9-])`;
const ANY_NUMBER = new RegExp(ALONE(NUMBER), "g");
// "Fix", "Fixes" or "Fixed" in any case, then a list of numbers joined by commas, "and" or "&".
const FIX_WORD = "(?<![A-Za-z])[Ff][Ii][Xx](?:[Ee][Ss]|[Ee][Dd])?:?";
const JOIN = "\\s*(?:,|&|\\band\\b)?\\s*";
const FIX_LIST = new RegExp(`${FIX_WORD}\\s+(${ALONE(NUMBER)}(?:${JOIN}${ALONE(NUMBER)})*)`, "g");

export type CommitWords = { fixes: string[]; mentions: string[] };

// With a project key, only that project's numbers are kept (D-118): "UTF-8" or another project's
// number is not this project's comment, so the hook does not send it and the server passes it by.
export function readCommitWords(message: string, projectKey?: string): CommitWords {
  const ours = (number: string) => projectKey === undefined || isProjectNumber(number, projectKey);
  const fixes = new Set<string>();
  for (const list of message.matchAll(FIX_LIST)) for (const number of list[1]!.match(ANY_NUMBER) ?? []) if (ours(number)) fixes.add(number);
  const mentions = new Set<string>();
  for (const number of message.match(ANY_NUMBER) ?? []) if (!fixes.has(number) && ours(number)) mentions.add(number);
  return { fixes: [...fixes], mentions: [...mentions] };
}

// Whether a number is written as one of this project's: its key in capitals, a dash, the number.
export function isProjectNumber(number: string, projectKey: string): boolean {
  const prefix = `${projectKey.toUpperCase()}-`;
  return number.startsWith(prefix) && /^[1-9][0-9]*$/.test(number.slice(prefix.length));
}

// The message's first line, which the thread shows as the commit's note.
export function firstLine(message: string): string {
  return (message.split(/\r?\n/).find((line) => line.trim() !== "") ?? "").trim().slice(0, 200);
}
