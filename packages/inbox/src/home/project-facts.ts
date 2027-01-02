import type { ProjectCard } from "@pinpointjs/shared/account";

export type Layout = "welcome" | "feature" | "grid" | "list";

export const FEATURE_MOST = 3;
export const GRID_MOST = 12;

export function layoutFor(count: number): Layout {
  if (count === 0) return "welcome";
  if (count <= FEATURE_MOST) return "feature";
  if (count <= GRID_MOST) return "grid";
  return "list";
}

export function commentsWord(count: number): string {
  return count === 1 ? "1 comment" : `${count.toLocaleString("en")} comments`;
}

export const STANDING = [
  { part: "waiting", words: "waiting", long: "Waiting for someone" },
  { part: "in_progress", words: "being worked on", long: "Being worked on" },
  { part: "fixed", words: "fixed", long: "Fixed, not yet checked" },
  { part: "done", words: "done", long: "Done" },
] as const;

export type Standing = (typeof STANDING)[number]["part"];

export function timeAgo(iso: string, now = Date.now()): string {
  const then = new Date(iso).getTime();
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes === 1 ? "1 minute ago" : `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function exactTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function matches(project: ProjectCard, words: string): boolean {
  const wanted = words.trim().toLowerCase();
  return !wanted || project.name.toLowerCase().includes(wanted) || project.key.toLowerCase().includes(wanted);
}

export function tileOf(project: ProjectCard): { letter: string; shade: number } {
  let sum = 0;
  for (const char of project.key) sum = (sum * 31 + char.charCodeAt(0)) % 997;
  return { letter: (project.name.trim()[0] ?? project.key[0] ?? "?").toUpperCase(), shade: sum % 5 };
}
