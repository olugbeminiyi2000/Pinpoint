"use client";

import { useMemo, useState } from "react";
import { Segmented } from "@/components/segmented";
import { Tag } from "@/components/tag";
import type { MonthSales } from "@/data/sales";
import { formatWholeMoney } from "@/lib/format";
import { SalesChart } from "./sales-chart";

type View = "revenue" | "orders";
const countOrders = (value: number) => String(Math.round(value));

// Two views of the same months sit behind one switch, never one under the other (D-039).
export function SalesCard({ months }: { months: MonthSales[] }) {
  const [view, setView] = useState<View>("revenue");
  const labels = useMemo(() => months.map((m) => m.month), [months]);
  const revenue = useMemo(() => months.map((m) => m.revenue), [months]);
  const counts = useMemo(() => months.map((m) => m.orders), [months]);
  return (
    <div className="card flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <p className="card-title">Sales by month</p>
          <div className="flex flex-wrap gap-1.5"><Tag>Dec 2025 to Nov 2026</Tag><Tag>Refunds taken off</Tag></div>
        </div>
        <Segmented<View>
          label="What the chart shows"
          value={view}
          onChange={setView}
          options={[{ value: "revenue", label: "Revenue" }, { value: "orders", label: "Orders" }]}
        />
      </div>
      {view === "revenue" ? (
        <SalesChart months={labels} values={revenue} name="Revenue" format={formatWholeMoney} />
      ) : (
        <SalesChart months={labels} values={counts} name="Orders" format={countOrders} />
      )}
    </div>
  );
}
