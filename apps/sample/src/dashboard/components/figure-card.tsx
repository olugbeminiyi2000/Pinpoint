import { Tag, type TagTone } from "@/components/tag";

// A headline figure (D-039): what it is, the value, one line on what it is made of, and how it
// moved, as a tag. A server component used four times on the dashboard.
export function FigureCard({ label, value, madeOf, change, upIsGood = true }: {
  label: string;
  value: string;
  madeOf: string;
  change: number;
  upIsGood?: boolean;
}) {
  const better = change === 0 ? null : (change > 0) === upIsGood;
  const tone: TagTone = better === null ? "plain" : better ? "good" : "bad";
  const words = `${change > 0 ? "Up" : change < 0 ? "Down" : "No change"}${change === 0 ? "" : ` ${Math.abs(change).toFixed(1)}%`} on last month`;
  return (
    <div className="card flex flex-col gap-2 p-5">
      <p className="text-sm font-medium text-text">{label}</p>
      <p className="text-4xl font-semibold tracking-tight text-ink tabular-nums">{value}</p>
      <p className="text-xs text-text">{madeOf}</p>
      <div><Tag tone={tone}>{words}</Tag></div>
    </div>
  );
}
