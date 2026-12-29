import { categories } from "@/data/products";
import { wait } from "@/lib/wait";
import { productProblems } from "@/products/lib/product-form";
import { addProduct, listProducts } from "@/products/lib/product-store";

export async function GET() {
  await wait(300);
  return Response.json(listProducts());
}

export async function POST(request: Request) {
  await wait(450);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const draft = {
    name: String(body?.name ?? ""),
    price: String(body?.price ?? ""),
    category: categories.find((c) => c === body?.category) ?? ("" as const),
    stock: String(body?.stock ?? ""),
  };
  if (Object.keys(productProblems(draft, true)).length > 0 || !draft.category) return Response.json({ error: "not valid" }, { status: 422 });
  return Response.json(addProduct({ name: draft.name.trim(), price: Number(draft.price), category: draft.category, stock: Number(draft.stock) }));
}
