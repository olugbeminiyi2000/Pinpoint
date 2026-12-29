// Pinpoint's own tooltip card (D-067): a short hint shown on hover and on keyboard focus, never the
// browser's own title box. Base UI places it and says it to screen readers.
import { Tooltip } from "@base-ui/react/tooltip";
import type { ReactElement, ReactNode } from "react";
import "./hint.css";

// `side`: where the card goes; below by default, beside where below would cover what matters (a
// box's cross, whose hint would sit on the box's first line).
export function Hint({ text, children, side }: { text: ReactNode; children: ReactElement; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8} side={side} className="hint-positioner">
          <Tooltip.Popup className="hint">{text}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

// Once around the app, so moving from one hint to the next shows the next at once.
export function HintProvider({ children }: { children: ReactNode }) {
  return <Tooltip.Provider delay={400}>{children}</Tooltip.Provider>;
}
