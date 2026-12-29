// Fernleaf Goods' made-up orders (D-038), made from a fixed seed so they are the same every run.
import { seeded } from "@/lib/seeded";
import { products } from "./products";

export type OrderStatus = "Paid" | "Packed" | "Shipped" | "Delivered" | "Refunded";

export interface OrderLine {
  productId: string;
  name: string;
  quantity: number;
  price: number;
}

export interface Order {
  id: string;
  customer: string;
  placedOn: string;
  status: OrderStatus;
  lines: OrderLine[];
  total: number;
}

const customers = [
  "Ada Mensah", "Bram Visser", "Chloe Arnaud", "Dev Raman", "Elif Kaya", "Felix Odum",
  "Grace Lindqvist", "Hugo Brandt", "Ines Moreau", "Jonah Pike", "Kemi Adeyemi", "Lars Holm",
  "Maya Torres", "Nils Berg", "Olu Bassey", "Priya Nair", "Quinn Ashby", "Rosa Delgado",
  "Sami Haddad", "Tara Quinlan", "Umar Sesay", "Vera Novak", "Wes Carter", "Yara Haddad",
];
const statuses: OrderStatus[] = ["Paid", "Packed", "Shipped", "Delivered", "Delivered", "Delivered", "Refunded"];

// The last day of the made-up data. Orders go back from here, one or two a day.
const lastDay = Date.UTC(2026, 10, 30);
const dayMs = 24 * 60 * 60 * 1000;

function makeOrders(count: number): Order[] {
  const next = seeded(1037);
  const pick = <T,>(list: T[]): T => list[Math.floor(next() * list.length)]!;
  const orders: Order[] = [];
  for (let i = 0; i < count; i++) {
    const lineCount = 1 + Math.floor(next() * 3);
    const lines: OrderLine[] = [];
    for (let j = 0; j < lineCount; j++) {
      const product = pick(products);
      lines.push({ productId: product.id, name: product.name, quantity: 1 + Math.floor(next() * 3), price: product.price });
    }
    const total = lines.reduce((sum, line) => sum + line.quantity * line.price, 0);
    orders.push({
      id: `FG-${1000 + count - i}`,
      customer: pick(customers),
      placedOn: new Date(lastDay - Math.floor(i / 1.5) * dayMs).toISOString(),
      status: i < 4 ? "Paid" : pick(statuses),
      lines,
      total,
    });
  }
  return orders;
}

/** Newest first. */
export const orders: Order[] = makeOrders(137);
