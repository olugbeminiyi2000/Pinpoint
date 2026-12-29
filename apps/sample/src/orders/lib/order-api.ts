import type { Order, OrderStatus } from "@/data/orders";
import { getJson } from "@/lib/read-error";

export const fetchOrders = () => getJson<Order[]>("/api/orders", "the orders");
export const fetchOrder = (id: string) => getJson<Order>(`/api/orders/${encodeURIComponent(id)}`, `order ${id}`);
export const changeStatus = (id: string, status: OrderStatus) =>
  getJson<Order>(`/api/orders/${encodeURIComponent(id)}`, `order ${id}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status }),
  });
