import type { Product } from "@/data/products";

// The add-product dialog sits in the page's header, the list below it: an event joins them.
const eventName = "fernleaf:product-added";

export const tellProductAdded = (product: Product) => window.dispatchEvent(new CustomEvent<Product>(eventName, { detail: product }));

export function onProductAdded(listener: (product: Product) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent<Product>).detail);
  window.addEventListener(eventName, handler);
  return () => window.removeEventListener(eventName, handler);
}
