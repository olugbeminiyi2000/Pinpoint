import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({ icon: Icon, title, why, fill, action, alert = false }: {
  icon: LucideIcon;
  title: string;
  why: string;
  fill?: string;
  action?: ReactNode;
  alert?: boolean;
}) {
  return (
    <div role={alert ? "alert" : undefined} className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <span className={`flex size-11 items-center justify-center rounded-full ${alert ? "bg-bad-soft text-bad" : "bg-brand-soft text-brand"}`}>
        <Icon aria-hidden className="size-5" />
      </span>
      <p className="card-title">{title}</p>
      <p className="max-w-md text-sm text-text">{why}{fill ? ` ${fill}` : ""}</p>
      {action}
    </div>
  );
}
