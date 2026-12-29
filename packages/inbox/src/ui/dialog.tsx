// A box over the page for one task (D-103): its title says the task, the page behind is dimmed and
// cannot be used, Escape or the cross closes it, and the keyboard stays inside it.
import { Dialog as Base } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Hint } from "./hint";
import "./dialog.css";

export function Dialog({ open, onClose, title, intro, children, tone = "plain", wide = false }: { open: boolean; onClose: () => void; title: string; intro?: ReactNode; children: ReactNode; tone?: "plain" | "danger"; wide?: boolean }) {
  return (
    <Base.Root open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <Base.Portal>
        <Base.Backdrop className="dialog-backdrop" />
        <Base.Viewport className="dialog-viewport">
          <Base.Popup className={`dialog dialog-${tone}${wide ? " dialog-wide" : ""}`}>
            <div className="dialog-head">
              <Base.Title className="dialog-title">{title}</Base.Title>
              <Hint text="Close" side="left">
                <Base.Close className="dialog-close" aria-label="Close">
                  <X size={16} aria-hidden="true" />
                </Base.Close>
              </Hint>
            </div>
            {intro ? <Base.Description className="dialog-intro soft">{intro}</Base.Description> : null}
            {children}
          </Base.Popup>
        </Base.Viewport>
      </Base.Portal>
    </Base.Root>
  );
}

// The buttons at the foot of a dialog: the main one last, on the right.
export function DialogFoot({ children }: { children: ReactNode }) {
  return <div className="dialog-foot">{children}</div>;
}
