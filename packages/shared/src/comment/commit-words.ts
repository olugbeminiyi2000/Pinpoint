const NUMBER = "[A-Z0-9][A-Z0-9-]{0,31}-[1-9][0-9]{0,9}";
const ALONE = (inner: string) => `(?<![A-Za-z0-9-])${inner}(?![A-Za-z0-9-])`;
const ANY_NUMBER = new RegExp(ALONE(NUMBER), "g");
const FIX_WORD = "(?<![A-Za-z])[Ff][Ii][Xx](?:[Ee][Ss]|[Ee][Dd])?:?";
const JOIN = "\\s*(?:,|&|\\band\\b)?\\s*";
const FIX_LIST = new RegExp(`${FIX_WORD}\\s+(${ALONE(NUMBER)}(?:${JOIN}${ALONE(NUMBER)})*)`, "g");

export type CommitWords = { fixes: string[]; mentions: string[] };

export function readCommitWords(message: string, projectKey?: string): CommitWords {
  const ours = (number: string) => projectKey === undefined || isProjectNumber(number, projectKey);
  const fixes = new Set<string>();
  for (const list of message.matchAll(FIX_LIST)) for (const number of list[1]!.match(ANY_NUMBER) ?? []) if (ours(number)) fixes.add(number);
  const mentions = new Set<string>();
  for (const number of message.match(ANY_NUMBER) ?? []) if (!fixes.has(number) && ours(number)) mentions.add(number);
  return { fixes: [...fixes], mentions: [...mentions] };
}

export function isProjectNumber(number: string, projectKey: string): boolean {
  const prefix = `${projectKey.toUpperCase()}-`;
  return number.startsWith(prefix) && /^[1-9][0-9]*$/.test(number.slice(prefix.length));
}

export function firstLine(message: string): string {
  return (message.split(/\r?\n/).find((line) => line.trim() !== "") ?? "").trim().slice(0, 200);
}
