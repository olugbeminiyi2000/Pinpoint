import type { OrderStatus } from "@/data/orders";

// Which status an order may move to next. Refunding is open to any order not yet refunded.
export const nextStep: Partial<Record<OrderStatus, OrderStatus>> = { Paid: "Packed", Packed: "Shipped", Shipped: "Delivered" };

export function canMove(from: OrderStatus, to: OrderStatus): boolean {
  if (to === "Refunded") return from !== "Refunded";
  return nextStep[from] === to;
}
