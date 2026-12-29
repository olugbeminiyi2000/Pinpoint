import type { TagTone } from "@/components/tag";
import type { OrderStatus } from "@/data/orders";

// Paid orders wait on the shop to pack them; refunds are marked as bad news.
export const statusTone: Record<OrderStatus, TagTone> = { Paid: "waiting", Packed: "plain", Shipped: "plain", Delivered: "good", Refunded: "bad" };
export const statusWords: Record<OrderStatus, string> = { Paid: "To pack", Packed: "Packed", Shipped: "Shipped", Delivered: "Delivered", Refunded: "Refunded" };
