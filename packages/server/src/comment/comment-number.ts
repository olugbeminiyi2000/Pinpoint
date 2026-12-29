// A comment's number as people see it: the project key in capitals, a dash, then the number the
// comment got in that project ("SAMPLE-12", design.md 1).
import { commentNumberSchema } from "@pinpointjs/shared";

export function formatNumber(projectKey: string, n: number): string {
  return `${projectKey.toUpperCase()}-${n}`;
}

// The project key and the number, or null when the text is not a comment number.
export function parseNumber(text: string): { projectKey: string; n: number } | null {
  if (!commentNumberSchema.safeParse(text).success) return null;
  const dash = text.lastIndexOf("-");
  return { projectKey: text.slice(0, dash).toLowerCase(), n: Number(text.slice(dash + 1)) };
}
