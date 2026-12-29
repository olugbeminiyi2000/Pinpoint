// "What happened before" (D-149, as in Sentry): a comment's steps, requests and errors in one line
// in time order, ending at the comment, so the moments before it read as a story.
import type { ChosenComment } from "@pinpointjs/shared/inbox";

export type StoryLine = { at: string; kind: "step" | "request" | "error" | "made"; words: string; detail: string | null; bad: boolean };

export function storyOf(comment: Pick<ChosenComment, "steps" | "requests" | "errors" | "created_at" | "author">): StoryLine[] {
  const lines: StoryLine[] = [
    ...comment.steps.map((s) => ({
      at: s.at,
      kind: "step" as const,
      words: s.kind === "key" ? `Pressed ${s.key ?? "a key"} on ${s.name}` : `Clicked ${s.name}`,
      detail: s.path,
      bad: false,
    })),
    ...comment.requests.map((r) => ({
      at: r.at,
      kind: "request" as const,
      words: `${r.method} ${pathOf(r.url)}`,
      detail: r.status === null ? "No answer" : `${r.status}${r.ms === null ? "" : `, ${Math.round(r.ms)} ms`}`,
      bad: r.status === null || r.status >= 400,
    })),
    ...comment.errors.map((e) => ({ at: e.at, kind: "error" as const, words: e.message, detail: e.source, bad: true })),
  ];
  // Oldest first. The sort keeps lines of the same moment in the order they were put together,
  // steps then requests then errors, so a step comes before what it asked for.
  lines.sort((a, b) => a.at.localeCompare(b.at));
  lines.push({ at: comment.created_at, kind: "made", words: `${comment.author.name} made the comment`, detail: null, bad: false });
  return lines;
}

// "12 s before", "3 min before", "at the time".
export function before(at: string, end: string): string {
  const seconds = Math.round((Date.parse(end) - Date.parse(at)) / 1000);
  if (seconds <= 0) return "at the time";
  if (seconds < 60) return `${seconds} s before`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min before` : `${Math.round(minutes / 60)} h before`;
}

// A request's address without its site: what a person recognises.
export function pathOf(url: string): string {
  try {
    const parsed = new URL(url, "http://x");
    // Pinpoint's own switches (pp, pp_open) say nothing about the page.
    parsed.searchParams.delete("pp");
    parsed.searchParams.delete("pp_open");
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
}
