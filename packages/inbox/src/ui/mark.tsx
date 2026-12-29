// Pinpoint's mark, the same drawing as the widget's button (packages/widget/src/ui/icons.tsx): a
// pointer pressing in, with the marks of a click.
import "./mark.css";

export function PinpointMark({ size = 24 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7.5 3.5 6.8 1.6" />
      <path d="M4.4 5.8 2.4 5.1" />
      <path d="M4.6 9.6 2.8 10.6" />
      <path d="M9 6l11 4.4-4.6 1.6 3.9 3.9-2.1 2.1-3.9-3.9L11.7 18z" fill="currentColor" fillOpacity=".18" />
    </svg>
  );
}

// The mark in its blue tile, with the name beside it.
export function Brand({ size = "normal" }: { size?: "normal" | "large" }) {
  return (
    <span className={`brand brand-${size}`}>
      <span className="brand-tile">
        <PinpointMark size={size === "large" ? 22 : 18} />
      </span>
      <span className="brand-name">Pinpoint</span>
    </span>
  );
}
