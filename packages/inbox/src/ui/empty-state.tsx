// An empty or failed card says what it is, why it is empty, and what fills it (a house rule): never a lone grey sentence.
import type { ReactNode } from "react";
import "./empty-state.css";

export function EmptyState({ icon, title, children, action, tone = "plain" }: { icon: ReactNode; title: string; children: ReactNode; action?: ReactNode; tone?: "plain" | "danger" }) {
  return (
    <div className={`empty empty-${tone}`}>
      <span className="empty-icon" aria-hidden="true">
        {icon}
      </span>
      <h2 className="empty-title">{title}</h2>
      <div className="empty-why">{children}</div>
      {action ? <div className="empty-action">{action}</div> : null}
    </div>
  );
}
