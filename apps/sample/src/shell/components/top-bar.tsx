import { NavLink } from "./nav-link";
import { AccountMenu } from "./account-menu";

// The top bar stays in place (D-039). On a phone it also carries the menu as one thin row.
export function TopBar() {
  return (
    <div className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
      <div className="flex h-[var(--app-bar-h)] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <p className="text-sm font-semibold text-ink lg:hidden">Fernleaf Goods</p>
        <span className="hidden lg:block" />
        <AccountMenu />
      </div>
      <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-2 pb-2 lg:hidden">
        <NavLink href="/" icon="dashboard">Dashboard</NavLink>
        <NavLink href="/orders" icon="orders">Orders</NavLink>
        <NavLink href="/products" icon="products">Products</NavLink>
      </nav>
    </div>
  );
}
