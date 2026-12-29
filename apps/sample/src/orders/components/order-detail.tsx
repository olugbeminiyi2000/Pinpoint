"use client";

import { PackageCheck, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { Loading } from "@/components/loading";
import { SaveMark } from "@/components/save-mark";
import { SectionHeading } from "@/components/section-heading";
import { Tag } from "@/components/tag";
import type { Order } from "@/data/orders";
import { useSaveState } from "@/hooks/use-save-state";
import { formatDay } from "@/lib/format";
import { changeStatus, fetchOrder } from "@/orders/lib/order-api";
import { nextStep } from "@/orders/lib/order-steps";
import { statusTone, statusWords } from "@/orders/lib/status-tone";
import { OrderLines } from "./order-lines";

const stepWords: Record<string, string> = { Packed: "Mark as packed", Shipped: "Mark as shipped", Delivered: "Mark as delivered" };

export function OrderDetail({ id }: { id: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const { state, run } = useSaveState();

  useEffect(() => {
    fetchOrder(id).then(setOrder, (error: Error) => setFailed(error.message));
  }, [id]);

  if (failed) return <div className="card"><EmptyState alert icon={TriangleAlert} title="This order could not be shown" why={failed} /></div>;
  if (!order) return <div className="card"><Loading label="Loading the order" className="min-h-72" /></div>;

  const next = nextStep[order.status];
  return (
    <section className="flex flex-col gap-3">
      <SectionHeading title="What was ordered" caption={`${order.lines.length} ${order.lines.length === 1 ? "product" : "products"}.`}>
        {next ? (
          <div className="flex items-center gap-3">
            <SaveMark state={state} />
            <button type="button" className="button-main" disabled={state.kind === "saving"} onClick={() => run(async () => setOrder(await changeStatus(order.id, next)))}>
              <PackageCheck aria-hidden className="size-4" />{stepWords[next]}
            </button>
          </div>
        ) : null}
      </SectionHeading>
      <div className="card flex flex-col gap-4 p-5">
        <div className="flex flex-wrap gap-1.5">
          <Tag tone={statusTone[order.status]}>{statusWords[order.status]}</Tag>
          <Tag>{order.customer}</Tag>
          <Tag>{`Placed ${formatDay(order.placedOn)}`}</Tag>
        </div>
        <OrderLines order={order} />
      </div>
    </section>
  );
}
