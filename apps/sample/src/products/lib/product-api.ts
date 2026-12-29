import type { Product } from "@/data/products";
import { getJson } from "@/lib/read-error";

export const fetchProducts = () => getJson<Product[]>("/api/products", "the products");
export const saveProduct = (product: Omit<Product, "id">) =>
  getJson<Product>("/api/products", "the new product", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(product) });
