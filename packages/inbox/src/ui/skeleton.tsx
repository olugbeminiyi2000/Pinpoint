// Loading shows the shape of what is coming (a house rule), not a turning ring.
import type { CSSProperties } from "react";
import "./skeleton.css";

export function Skeleton({ width, height = 14, round = false }: { width?: CSSProperties["width"]; height?: CSSProperties["height"]; round?: boolean }) {
  return <span className={`skeleton${round ? " skeleton-round" : ""}`} style={{ width, height }} aria-hidden="true" />;
}
