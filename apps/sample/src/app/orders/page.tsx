import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { OrdersList } from "@/orders/components/orders-list";

export const metadata: Metadata = { title: "Orders" };

export default function OrdersPage() {
  return (
    <>
      <PageHeader title="Orders" line="Every order placed in the shop, newest first." />
      <OrdersList />
    </>
  );
}
