export const LOOK_AROUND = 40;

function opens(line: string, tag: string): boolean {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`<${escaped}(?=[\\s>/]|$)`).test(line);
}

export function opensComponent(line: string | undefined): boolean {
  return line !== undefined && /<[A-Z][\w.]*(?=[\s>/]|$)/.test(line);
}

export function nearestTag(lines: readonly string[], tag: string | readonly string[], around: number, reach = LOOK_AROUND): number | null {
  const tags = typeof tag === "string" ? [tag] : tag;
  for (let step = 0; step <= reach; step++) {
    for (const n of step === 0 ? [around] : [around - step, around + step]) {
      if (n >= 1 && n <= lines.length && tags.some((t) => opens(lines[n - 1]!, t))) return n;
    }
  }
  return null;
}
