import { listOrders } from "@/orders/lib/order-store";
import { wait } from "@/lib/wait";

export async function GET() {
  await wait(350);
  return Response.json(listOrders());
}
