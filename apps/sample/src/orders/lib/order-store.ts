import { orders, type Order, type OrderStatus } from "@/data/orders";

const changed = new Map<string, OrderStatus>();

const withChanges = (order: Order): Order => ({ ...order, status: changed.get(order.id) ?? order.status });

export const listOrders = (): Order[] => orders.map(withChanges);

export function findOrder(id: string): Order | undefined {
  const order = orders.find((o) => o.id === id);
  return order ? withChanges(order) : undefined;
}

export function setStatus(id: string, status: OrderStatus): Order | undefined {
  if (!orders.some((o) => o.id === id)) return undefined;
  changed.set(id, status);
  return findOrder(id);
}
