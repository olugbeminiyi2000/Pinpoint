"use client";

import { Package, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { Loading } from "@/components/loading";
import { Pager } from "@/components/pager";
import { SearchBox } from "@/components/search-box";
import { categories, type Product } from "@/data/products";
import { useListSearch } from "@/hooks/use-list-search";
import { usePaging } from "@/hooks/use-paging";
import { useRemembered } from "@/hooks/use-remembered";
import { onProductAdded } from "@/products/lib/product-added";
import { fetchProducts } from "@/products/lib/product-api";
import { ProductCard } from "./product-card";

export function ProductsList() {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [category, setCategory] = useRemembered("category", "");
  const [query, setQuery] = useRemembered("q", "");
  const textOf = useCallback((p: Product) => `${p.id} ${p.name}`, []);

  useEffect(() => {
    fetchProducts().then(setProducts, (error: Error) => setFailed(error.message));
  }, []);
  useEffect(() => onProductAdded((p) => setProducts((list) => (list ? [p, ...list] : list))), []);

  const inCategory = (products ?? []).filter((p) => !category || p.category === category);
  const found = useListSearch(inCategory, textOf, query);
  const paging = usePaging(found.length, 12, "products", [12, 24, 48]);

  if (failed) return <div className="card"><EmptyState alert icon={TriangleAlert} title="The products could not be shown" why={failed} /></div>;
  if (!products) return <div className="card"><Loading label="Loading the products" className="min-h-96" /></div>;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-text">
          Category
          <select className="field w-auto" value={category} onChange={(e) => { setCategory(e.target.value); paging.setPage(1); }}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <SearchBox value={query} onChange={(q) => { setQuery(q); paging.setPage(1); }} searches="Product name or number" />
      </div>
      {found.length === 0 ? (
        <EmptyState icon={Package} title="No product matches" why={query ? `Nothing here matches "${query}".` : "There are no products in this category yet."} fill="Try another word or category, or add a product." />
      ) : (
        <div className="card overflow-clip">
          <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {paging.slice(found).map((product) => <ProductCard key={product.id} product={product} />)}
          </div>
          <Pager paging={paging} />
        </div>
      )}
    </section>
  );
}
