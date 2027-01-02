import { orders } from "@/data/orders";
import { NavLink } from "./nav-link";

export function SideMenu() {
  const toPack = orders.filter((order) => order.status === "Paid").length;
  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col gap-6 border-r border-line bg-surface px-3 py-4 lg:flex">
      <div className="px-3">
        <p className="text-sm font-semibold text-ink">Fernleaf Goods</p>
        <p className="text-xs text-faint">Shop back office</p>
      </div>
      <nav aria-label="Main">
        <ul className="flex flex-col gap-1">
          <li><NavLink href="/" icon="dashboard">Dashboard</NavLink></li>
          <li><NavLink href="/orders" icon="orders" count={toPack}>Orders</NavLink></li>
          <li><NavLink href="/products" icon="products">Products</NavLink></li>
        </ul>
      </nav>
    </aside>
  );
}
