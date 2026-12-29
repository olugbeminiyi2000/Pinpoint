import { PageHeader } from "@/components/page-header";
import { SectionHeading } from "@/components/section-heading";
import { FigureCard } from "@/dashboard/components/figure-card";
import { SalesCard } from "@/dashboard/components/sales-card";
import { TopProductsCard } from "@/dashboard/components/top-products-card";
import { VisitorsCard } from "@/dashboard/components/visitors-card";
import { dailyVisitors, headline, monthlySales } from "@/data/sales";
import { formatMoney, formatWholeMoney } from "@/lib/format";

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" line="How the shop did in November 2026." />
      <section className="flex flex-col gap-3">
        <SectionHeading title="This month" caption="November 2026, compared with October." />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <FigureCard label="Revenue" value={formatWholeMoney(headline.revenue)} madeOf="Every paid order, with refunds taken off." change={headline.revenueChange} />
          <FigureCard label="Orders" value={String(headline.orders)} madeOf="Orders paid for this month, refunded ones included." change={headline.ordersChange} />
          <FigureCard label="Average order" value={formatMoney(headline.averageOrder)} madeOf="Revenue divided by the orders paid for." change={headline.averageOrderChange} />
          <FigureCard label="Returned" value={`${headline.returnRate}%`} madeOf="Share of orders sent back for a refund." change={headline.returnRateChange} upIsGood={false} />
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <SectionHeading title="Sales" caption="The last twelve months, and who came to the shop." />
        <div className="grid gap-4 xl:grid-cols-3">
          <div className="xl:col-span-2"><SalesCard months={monthlySales} /></div>
          <div className="flex flex-col gap-4">
            <VisitorsCard points={dailyVisitors} />
            <TopProductsCard />
          </div>
        </div>
      </section>
    </>
  );
}
