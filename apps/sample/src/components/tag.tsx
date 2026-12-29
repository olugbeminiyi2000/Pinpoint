// A short fact as a pill (D-039), never joined to others with a dot. Tone only where it means
// something: good, bad, or waiting on someone.
export type TagTone = "plain" | "good" | "bad" | "waiting";

const tones: Record<TagTone, string> = {
  plain: "bg-canvas text-text border-line",
  good: "bg-brand-soft text-brand-strong border-transparent",
  bad: "bg-bad-soft text-bad border-transparent",
  waiting: "bg-waiting-soft text-waiting border-transparent",
};

export function Tag({ children, tone = "plain" }: { children: string; tone?: TagTone }) {
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}
