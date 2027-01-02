export const SOURCE = "src/overview/turnover-card.tsx";

export function sameText(): string {
  return JSON.stringify({ file: SOURCE, elements: [{ id: "h2k8w1q0zd", filler: "x".repeat(2_000_000) }] });
}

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

