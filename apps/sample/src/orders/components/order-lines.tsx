import type { Order } from "@/data/orders";
import { formatMoney } from "@/lib/format";

export function OrderLines({ order }: { order: Order }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-line text-left text-xs text-faint">
          <th className="py-2 font-medium">Product</th>
          <th className="py-2 text-right font-medium">Quantity</th>
          <th className="py-2 text-right font-medium">Price each</th>
          <th className="py-2 text-right font-medium">Line total</th>
        </tr>
      </thead>
      <tbody>
        {order.lines.map((line, i) => (
          <tr key={`${line.productId}-${i}`} className="border-b border-line last:border-0">
            <td className="py-2 text-ink">{line.name}</td>
            <td className="py-2 text-right tabular-nums">{line.quantity}</td>
            <td className="py-2 text-right tabular-nums">{formatMoney(line.price)}</td>
            <td className="py-2 text-right tabular-nums">{formatMoney(line.price * line.quantity)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={3} className="pt-3 text-right font-medium text-ink">Order total</td>
          <td className="pt-3 text-right font-semibold text-ink tabular-nums">{formatMoney(order.total)}</td>
        </tr>
      </tfoot>
    </table>
  );
}
