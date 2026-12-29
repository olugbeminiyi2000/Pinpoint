import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { Breadcrumbs } from "@/navigation/components/breadcrumbs";
import { OrderDetail } from "@/orders/components/order-detail";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return { title: `Order ${(await params).id}` };
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <>
      <PageHeader
        above={<Breadcrumbs trail={[{ label: "Orders", href: "/orders" }, { label: id }]} />}
        title={`Order ${id}`}
        line="What was ordered, and where it is on its way to the customer."
      />
      <OrderDetail id={id} />
    </>
  );
}
