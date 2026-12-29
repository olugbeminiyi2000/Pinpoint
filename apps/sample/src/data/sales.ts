// Fernleaf Goods' made-up sales figures (D-038), fixed so pictures and tests repeat exactly.

export interface MonthSales {
  month: string;
  revenue: number;
  orders: number;
}

export const monthlySales: MonthSales[] = [
  { month: "Dec", revenue: 18400, orders: 41 }, { month: "Jan", revenue: 12100, orders: 27 }, { month: "Feb", revenue: 11800, orders: 26 },
  { month: "Mar", revenue: 13900, orders: 31 }, { month: "Apr", revenue: 15200, orders: 34 }, { month: "May", revenue: 16800, orders: 37 },
  { month: "Jun", revenue: 15900, orders: 35 }, { month: "Jul", revenue: 14700, orders: 33 }, { month: "Aug", revenue: 15300, orders: 34 },
  { month: "Sep", revenue: 17100, orders: 38 }, { month: "Oct", revenue: 19600, orders: 43 }, { month: "Nov", revenue: 21200, orders: 46 },
];

/** Visitors a day over the last 30 days, oldest first. */
export const dailyVisitors: number[] = [
  412, 398, 455, 470, 433, 389, 360, 402, 488, 510, 497, 455, 430, 418, 476,
  520, 548, 531, 502, 468, 455, 490, 533, 571, 590, 564, 540, 602, 633, 618,
];

export const headline = {
  revenue: 21200,
  revenueChange: 8.2,
  orders: 46,
  ordersChange: 4.5,
  averageOrder: 460.87,
  averageOrderChange: 3.6,
  returnRate: 2.1,
  returnRateChange: -0.4,
};
