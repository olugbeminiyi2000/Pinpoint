export function sameText(): string {
  return JSON.stringify({ file: "src/overview/turnover-card.tsx", filler: "x".repeat(2_000_000) });
}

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
