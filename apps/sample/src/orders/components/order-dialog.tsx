"use client";

import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import Link from "next/link";
import { Tag } from "@/components/tag";
import type { Order } from "@/data/orders";
import { formatDay } from "@/lib/format";
import { statusTone, statusWords } from "@/orders/lib/status-tone";
import { OrderLines } from "./order-lines";

// An order at a glance, in a Base UI dialog: a portal at the end of the page with a focus trap,
// closed by Esc or a click outside, as dialog libraries do.
export function OrderDialog({ order, onClose }: { order: Order | null; onClose: () => void }) {
  return (
    <Dialog.Root open={order !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-ink/30" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 flex max-h-[85vh] w-[min(36rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-xl bg-surface p-6 shadow-xl outline-none">
          {order ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1.5">
                  <Dialog.Title className="text-xl font-semibold text-ink">Order {order.id}</Dialog.Title>
                  <div className="flex flex-wrap gap-1.5">
                    <Tag tone={statusTone[order.status]}>{statusWords[order.status]}</Tag>
                    <Tag>{order.customer}</Tag>
                    <Tag>{`Placed ${formatDay(order.placedOn)}`}</Tag>
                  </div>
                </div>
                <Dialog.Close className="icon-button -m-2" aria-label="Close" title="Close"><X aria-hidden className="size-4" /></Dialog.Close>
              </div>
              <Dialog.Description className="sr-only">What was ordered, and the order total.</Dialog.Description>
              <OrderLines order={order} />
              <div className="flex justify-end">
                <Link href={`/orders/${order.id}`} className="button-main" onClick={onClose}>Open the order</Link>
              </div>
            </>
          ) : null}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
