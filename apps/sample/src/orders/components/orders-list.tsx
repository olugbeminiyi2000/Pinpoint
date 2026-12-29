"use client";

import { ShoppingBag, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { Loading } from "@/components/loading";
import { Pager } from "@/components/pager";
import { SearchBox } from "@/components/search-box";
import { Segmented } from "@/components/segmented";
import { Tag } from "@/components/tag";
import type { Order } from "@/data/orders";
import { useListSearch } from "@/hooks/use-list-search";
import { usePaging } from "@/hooks/use-paging";
import { useRemembered } from "@/hooks/use-remembered";
import { formatDay, formatMoney } from "@/lib/format";
import { fetchOrders } from "@/orders/lib/order-api";
import { groupHolds, isGroup, orderSearchText, type OrderGroup } from "@/orders/lib/order-groups";
import { statusTone, statusWords } from "@/orders/lib/status-tone";
import { OrderDialog } from "./order-dialog";
import { OrderMenu } from "./order-menu";
import { RefundDialog } from "./refund-dialog";

const firstSize = 10;

export function OrdersList() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [groupText, setGroup] = useRemembered("group", "all");
  const [query, setQuery] = useRemembered("q", "");
  const [viewing, setViewing] = useState<Order | null>(null);
  const [refunding, setRefunding] = useState<Order | null>(null);
  const group: OrderGroup = isGroup(groupText) ? groupText : "all";

  useEffect(() => {
    fetchOrders().then(setOrders, (error: Error) => setFailed(error.message));
  }, []);

  const inGroup = (orders ?? []).filter(groupHolds[group]);
  const found = useListSearch(inGroup, orderSearchText, query);
  const paging = usePaging(found.length, firstSize, "orders");
  const count = (g: OrderGroup) => (orders ?? []).filter(groupHolds[g]).length;
  const replace = (changed: Order) => setOrders((list) => list?.map((o) => (o.id === changed.id ? changed : o)) ?? null);

  if (failed) return <div className="card"><EmptyState alert icon={TriangleAlert} title="The orders could not be shown" why={failed} /></div>;
  if (!orders) return <div className="card"><Loading label="Loading the orders" className="min-h-96" /></div>;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented<OrderGroup>
          label="Which orders"
          value={group}
          onChange={(g) => { setGroup(g); paging.setPage(1); }}
          options={[
            { value: "all", label: "All", count: count("all") },
            { value: "to-pack", label: "To pack", count: count("to-pack"), waiting: true },
            { value: "on-the-way", label: "On the way", count: count("on-the-way") },
            { value: "delivered", label: "Delivered", count: count("delivered") },
            { value: "refunded", label: "Refunded", count: count("refunded") },
          ]}
        />
        <SearchBox value={query} onChange={(q) => { setQuery(q); paging.setPage(1); }} searches="Order number, customer or product" />
      </div>
      <div className="card overflow-clip">
        {found.length === 0 ? (
          <EmptyState icon={ShoppingBag} title="No order matches" why={query ? `Nothing in this list matches "${query}".` : "There are no orders in this list."} fill="Try another word, or choose All." />
        ) : (
          <>
            {/* relative: the hidden "Actions" label is placed against this box, so it scrolls with the
                table instead of widening the page. */}
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[44rem] text-sm">
                <thead>
                  <tr className="border-b border-line bg-canvas text-left text-xs text-faint">
                    <th className="px-4 py-2.5 font-medium">Order</th>
                    <th className="px-4 py-2.5 font-medium">Customer</th>
                    <th className="px-4 py-2.5 font-medium">Placed</th>
                    <th className="px-4 py-2.5 text-right font-medium">Items</th>
                    <th className="px-4 py-2.5 text-right font-medium">Total</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {paging.slice(found).map((order) => (
                    <tr key={order.id} className="border-b border-line last:border-0 hover:bg-canvas/60">
                      <td className="px-4 py-2"><Link href={`/orders/${order.id}`} className="font-medium text-brand hover:underline">{order.id}</Link></td>
                      <td className="px-4 py-2 text-ink">{order.customer}</td>
                      <td className="px-4 py-2 text-text">{formatDay(order.placedOn)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{order.lines.reduce((n, l) => n + l.quantity, 0)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{formatMoney(order.total)}</td>
                      <td className="px-4 py-2"><Tag tone={statusTone[order.status]}>{statusWords[order.status]}</Tag></td>
                      <td className="px-2 py-1 text-right"><OrderMenu order={order} onView={() => setViewing(order)} onRefund={() => setRefunding(order)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager paging={paging} />
          </>
        )}
      </div>
      <OrderDialog order={viewing} onClose={() => setViewing(null)} />
      <RefundDialog order={refunding} onClose={() => setRefunding(null)} onRefunded={replace} />
    </section>
  );
}
