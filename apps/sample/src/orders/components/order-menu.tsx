"use client";

import { Menu } from "@base-ui/react/menu";
import { Copy, Eye, MoreVertical, Undo2 } from "lucide-react";
import type { Order } from "@/data/orders";
import { announce } from "@/shell/lib/notice";

// A row's actions in one menu (D-039); the one that undoes a sale comes last, apart, in red.
export function OrderMenu({ order, onView, onRefund }: { order: Order; onView: () => void; onRefund: () => void }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(order.id);
      announce(`Copied ${order.id}.`);
    } catch {
      announce(`Could not copy ${order.id}: this browser did not allow it. Select the number and copy it instead.`, "bad");
    }
  };
  return (
    <Menu.Root>
      <Menu.Trigger className="icon-button" title={`More actions for ${order.id}`} aria-label={`More actions for ${order.id}`}>
        <MoreVertical aria-hidden className="size-4" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={4} align="end">
          <Menu.Popup className="min-w-48 rounded-xl border border-line bg-surface p-1 text-sm shadow-lg outline-none">
            <Menu.Item className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-ink data-[highlighted]:bg-canvas" onClick={onView}>
              <Eye aria-hidden className="size-4" />View order…
            </Menu.Item>
            <Menu.Item className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-ink data-[highlighted]:bg-canvas" onClick={copy}>
              <Copy aria-hidden className="size-4" />Copy order number
            </Menu.Item>
            <Menu.Separator className="my-1 h-px bg-line" />
            <Menu.Item
              disabled={order.status === "Refunded"}
              className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-bad data-[disabled]:opacity-40 data-[highlighted]:bg-bad-soft"
              onClick={onRefund}
            >
              <Undo2 aria-hidden className="size-4" />Refund…
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
