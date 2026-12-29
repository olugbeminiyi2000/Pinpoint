// Piece texts for the tests. They are about 2 MB, so a write takes long enough for other
// processes to land in the middle of it, which is what tore a piece in the stamping spike.

export const SOURCE = "src/overview/turnover-card.tsx";

// What every pass of SOURCE writes: the same text each time, as in a real build.
export function sameText(): string {
  return JSON.stringify({ file: SOURCE, elements: [{ id: "h2k8w1q0zd", filler: "x".repeat(2_000_000) }] });
}

// A different text per writer, with a different length, to check that even writes that
// disagree never mix inside one piece.
export function writerText(writer: number): string {
  return JSON.stringify({ file: SOURCE, elements: [{ writer, filler: "x".repeat(2_000_000 + writer * 997) }] });
}

export function isWholeWriterText(text: string): boolean {
  try {
    const writer = (JSON.parse(text) as { elements: [{ writer: number }] }).elements[0].writer;
    return text === writerText(writer);
  } catch {
    return false;
  }
}

