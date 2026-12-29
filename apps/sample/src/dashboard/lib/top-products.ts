import type { Order } from "@/data/orders";

export interface ProductSold {
  productId: string;
  name: string;
  units: number;
}

// Units sold per product across orders that were not refunded, most first.
export function topProducts(orders: Order[], count: number): ProductSold[] {
  const sold = new Map<string, ProductSold>();
  for (const order of orders) {
    if (order.status === "Refunded") continue;
    for (const line of order.lines) {
      const entry = sold.get(line.productId) ?? { productId: line.productId, name: line.name, units: 0 };
      entry.units += line.quantity;
      sold.set(line.productId, entry);
    }
  }
  return [...sold.values()].sort((a, b) => b.units - a.units || a.name.localeCompare(b.name)).slice(0, count);
}
