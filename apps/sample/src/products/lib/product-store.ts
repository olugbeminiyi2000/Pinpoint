import { products, type Product } from "@/data/products";

const added: Product[] = [];

export const listProducts = (): Product[] => [...added, ...products];

export function addProduct(product: Omit<Product, "id">): Product {
  const saved = { ...product, id: `P-${900 + added.length + 1}` };
  added.unshift(saved);
  return saved;
}
