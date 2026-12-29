import type { TagTone } from "@/components/tag";

export function stockTag(stock: number): { words: string; tone: TagTone } {
  if (stock === 0) return { words: "Out of stock", tone: "bad" };
  if (stock < 10) return { words: `Low: ${stock} left`, tone: "waiting" };
  return { words: `${stock} in stock`, tone: "plain" };
}
