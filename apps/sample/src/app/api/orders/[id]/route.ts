import type { OrderStatus } from "@/data/orders";
import { canMove } from "@/orders/lib/order-steps";
import { findOrder, setStatus } from "@/orders/lib/order-store";
import { wait } from "@/lib/wait";

const statuses: OrderStatus[] = ["Paid", "Packed", "Shipped", "Delivered", "Refunded"];

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await wait(250);
  const order = findOrder((await params).id);
  return order ? Response.json(order) : Response.json({ error: "not found" }, { status: 404 });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await wait(400);
  const order = findOrder((await params).id);
  if (!order) return Response.json({ error: "not found" }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { status?: string } | null;
  const status = statuses.find((s) => s === body?.status);
  if (!status || !canMove(order.status, status)) return Response.json({ error: "not allowed" }, { status: 409 });
  return Response.json(setStatus(order.id, status));
}
