// The one loading look (D-039): a turning ring and a few words, centred in the space the data
// will take, so little moves when it arrives. Never grey placeholder shapes.
export function Loading({ label, className = "" }: { label: string; className?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className={`flex min-h-32 flex-col items-center justify-center gap-3 text-sm text-text ${className}`}>
      <span aria-hidden className="size-6 animate-spin rounded-full border-2 border-line border-t-brand" />
      {label}
    </div>
  );
}
