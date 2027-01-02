import type { OrderStatus } from "@/data/orders";

export const nextStep: Partial<Record<OrderStatus, OrderStatus>> = { Paid: "Packed", Packed: "Shipped", Shipped: "Delivered" };

export function canMove(from: OrderStatus, to: OrderStatus): boolean {
  if (to === "Refunded") return from !== "Refunded";
  return nextStep[from] === to;
}
