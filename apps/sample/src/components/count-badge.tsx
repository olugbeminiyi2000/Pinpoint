// A count after a plain name (D-039). Amber only for what still waits on someone.
export function CountBadge({ count, waiting = false }: { count: number; waiting?: boolean }) {
  const tone = waiting && count > 0 ? "bg-waiting-soft text-waiting" : "bg-canvas text-faint";
  return <span className={`ml-1.5 inline-flex min-w-5 justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums ${tone}`}>{count}</span>;
}
