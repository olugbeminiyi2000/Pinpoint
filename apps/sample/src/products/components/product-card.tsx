import { Tag } from "@/components/tag";
import type { Product } from "@/data/products";
import { formatMoney } from "@/lib/format";
import { stockTag } from "@/products/lib/stock-tag";

export function ProductCard({ product }: { product: Product }) {
  const stock = stockTag(product.stock);
  return (
    <article className="card flex flex-col gap-3 p-4">
      <div aria-hidden className="flex h-28 items-center justify-center rounded-lg bg-brand-soft text-2xl font-semibold text-brand">
        {product.name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="card-title">{product.name}</h3>
        <p className="text-xl font-semibold text-ink tabular-nums">{formatMoney(product.price)}</p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Tag>{product.category}</Tag>
        <Tag tone={stock.tone}>{stock.words}</Tag>
      </div>
    </article>
  );
}
