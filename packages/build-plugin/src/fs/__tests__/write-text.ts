// Texts for the write tests. They are about 2 MB, so a write takes long enough for other
// processes to land in the middle of it, which is what tore a file in the stamping spike.

// What every pass of a file writes: the same text each time, as in a real build.
export function sameText(): string {
  return JSON.stringify({ file: "src/overview/turnover-card.tsx", filler: "x".repeat(2_000_000) });
}

// A different text per writer, with a different length, to check that even writes that
// disagree never mix inside one file.
export function writerText(writer: number): string {
  return JSON.stringify({ writer, filler: "x".repeat(2_000_000 + writer * 997) });
}

export function isWhole(text: string): boolean {
  if (text === sameText()) return true;
  try {
    const writer = (JSON.parse(text) as { writer: number }).writer;
    return text === writerText(writer);
  } catch {
    return false;
  }
}
