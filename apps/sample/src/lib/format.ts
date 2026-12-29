const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const wholeMoney = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const formatMoney = (amount: number): string => money.format(amount);
export const formatWholeMoney = (amount: number): string => wholeMoney.format(amount);
export const formatDay = (iso: string): string => day.format(new Date(iso));
