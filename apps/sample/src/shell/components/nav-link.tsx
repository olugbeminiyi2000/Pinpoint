"use client";

import { LayoutDashboard, Package, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CountBadge } from "@/components/count-badge";

const icons = { dashboard: LayoutDashboard, orders: ShoppingBag, products: Package };

export function NavLink({ href, icon, count, children }: { href: string; icon: keyof typeof icons; count?: number; children: string }) {
  const path = usePathname();
  const here = href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
  const Icon = icons[icon];
  return (
    <Link
      href={href}
      aria-current={here ? "page" : undefined}
      className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium lg:min-h-9 ${here ? "bg-brand-soft text-brand-strong" : "text-text hover:bg-canvas hover:text-ink"}`}
    >
      <Icon aria-hidden className="size-4" />
      <span className="flex-1">{children}</span>
      {count !== undefined ? <CountBadge count={count} waiting /> : null}
    </Link>
  );
}
