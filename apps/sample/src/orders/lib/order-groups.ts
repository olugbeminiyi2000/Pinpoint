import type { Order } from "@/data/orders";

// The orders list's switch: each choice and which orders it holds.
export type OrderGroup = "all" | "to-pack" | "on-the-way" | "delivered" | "refunded";

export const groupHolds: Record<OrderGroup, (order: Order) => boolean> = {
  all: () => true,
  "to-pack": (o) => o.status === "Paid",
  "on-the-way": (o) => o.status === "Packed" || o.status === "Shipped",
  delivered: (o) => o.status === "Delivered",
  refunded: (o) => o.status === "Refunded",
};

export const isGroup = (value: string): value is OrderGroup => value in groupHolds;

/** The text a search looks through for one order: number, customer and every product. */
export const orderSearchText = (order: Order): string => [order.id, order.customer, ...order.lines.map((l) => l.name)].join(" ");
