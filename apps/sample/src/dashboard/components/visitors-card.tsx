import { Tag } from "@/components/tag";
import { VisitorsTrend } from "./visitors-trend";

export function VisitorsCard({ points }: { points: number[] }) {
  const average = Math.round(points.reduce((sum, v) => sum + v, 0) / points.length);
  return (
    <div className="card flex flex-col gap-4 p-5">
      <div className="flex flex-col gap-1.5">
        <p className="card-title">Visitors per day</p>
        <div className="flex flex-wrap gap-1.5"><Tag>Last 30 days</Tag></div>
      </div>
      <div>
        <p className="text-xl font-semibold text-ink tabular-nums">{average}</p>
        <p className="text-xs text-text">Average per day: people who opened the shop, each counted once a day.</p>
      </div>
      <VisitorsTrend points={points} />
    </div>
  );
}
