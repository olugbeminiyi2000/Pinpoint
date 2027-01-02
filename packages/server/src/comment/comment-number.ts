import { commentNumberSchema } from "@pinpointjs/shared";

export function formatNumber(projectKey: string, n: number): string {
  return `${projectKey.toUpperCase()}-${n}`;
}

export function parseNumber(text: string): { projectKey: string; n: number } | null {
  if (!commentNumberSchema.safeParse(text).success) return null;
  const dash = text.lastIndexOf("-");
  return { projectKey: text.slice(0, dash).toLowerCase(), n: Number(text.slice(dash + 1)) };
}
