// A message about the whole screen or form, above it: what went wrong, or something to know.
import { CircleAlert, Info } from "lucide-react";
import type { ReactNode } from "react";
import "./alert.css";

export function Alert({ tone = "danger", title, children }: { tone?: "danger" | "info" | "warn"; title?: string; children: ReactNode }) {
  const Icon = tone === "info" ? Info : CircleAlert;
  return (
    <div className={`alert alert-${tone}`} role={tone === "danger" ? "alert" : "status"}>
      <Icon size={18} aria-hidden="true" className="alert-icon" />
      <div className="alert-body">
        {title ? <p className="alert-title">{title}</p> : null}
        <div>{children}</div>
      </div>
    </div>
  );
}
