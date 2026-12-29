import { categories, type Category } from "@/data/products";

// Checks for the add-product form, run on each keystroke (D-039). A number still being typed
// ("12." or a lone "-") is checked once the box is left or the form is sent.
export interface ProductDraft {
  name: string;
  price: string;
  category: Category | "";
  stock: string;
}

export type ProductProblems = Partial<Record<keyof ProductDraft, string>>;

export const halfTyped = (text: string): boolean => /^-?$|^-?\d*\.$/.test(text.trim());

export function productProblems(draft: ProductDraft, finished: boolean): ProductProblems {
  const problems: ProductProblems = {};
  const name = draft.name.trim();
  if (!name) problems.name = "Name needed: type what the product is called, such as \"Oak side table\".";
  else if (name.length > 60) problems.name = "Too long: at most 60 letters. Shorten the name.";

  const price = draft.price.trim();
  if (!price) problems.price = "Price needed: type the price in dollars, such as 24.50.";
  else if (finished || !halfTyped(price)) {
    if (!/^-?\d*\.?\d*$/.test(price) || Number.isNaN(Number(price))) problems.price = "Not a number: type the price in dollars, such as 24.50.";
    else if (/\.\d{3,}$/.test(price)) problems.price = "Too many decimals: at most 2. Type cents as two figures, such as 24.50.";
    else if (Number(price) <= 0) problems.price = "Too low: a price is more than $0. Type the price, such as 24.50.";
    else if (Number(price) > 10000) problems.price = "Too high: at most $10,000 in this shop. Check the price.";
  }

  if (!draft.category || !categories.includes(draft.category)) problems.category = "Category needed: choose where the product sits in the shop.";

  const stock = draft.stock.trim();
  if (stock === "") problems.stock = "Stock needed: type how many are in the store room, or 0.";
  else if (!/^\d+$/.test(stock)) problems.stock = "Not a whole number: type how many are in stock, such as 12.";
  else if (Number(stock) > 99999) problems.stock = "Too high: at most 99,999. Check the count.";
  return problems;
}
