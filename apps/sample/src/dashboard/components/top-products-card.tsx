import { Tag } from "@/components/tag";
import { orders } from "@/data/orders";
import { topProducts } from "@/dashboard/lib/top-products";

// Bars drawn in plain HTML and CSS, the third way the dashboard draws a chart.
export function TopProductsCard() {
  const top = topProducts(orders, 5);
  const most = top[0]?.units ?? 1;
  return (
    <div className="card flex flex-col gap-4 p-5">
      <div className="flex flex-col gap-1.5">
        <p className="card-title">Best sellers</p>
        <div className="flex flex-wrap gap-1.5"><Tag>Units sold</Tag><Tag>Refunds left out</Tag></div>
      </div>
      <ol className="flex flex-col gap-3">
        {top.map((product) => (
          <li key={product.productId} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="text-ink">{product.name}</span>
              <span className="text-text tabular-nums">{product.units}</span>
            </div>
            <div className="h-2 rounded-full bg-canvas">
              <div className="h-2 rounded-full bg-chart-2" style={{ width: `${(product.units / most) * 100}%` }} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
