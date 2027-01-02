import type { Order } from "@/data/orders";

export type OrderGroup = "all" | "to-pack" | "on-the-way" | "delivered" | "refunded";

export const groupHolds: Record<OrderGroup, (order: Order) => boolean> = {
  all: () => true,
  "to-pack": (o) => o.status === "Paid",
  "on-the-way": (o) => o.status === "Packed" || o.status === "Shipped",
  delivered: (o) => o.status === "Delivered",
  refunded: (o) => o.status === "Refunded",
};

export const isGroup = (value: string): value is OrderGroup => value in groupHolds;

export const orderSearchText = (order: Order): string => [order.id, order.customer, ...order.lines.map((l) => l.name)].join(" ");
