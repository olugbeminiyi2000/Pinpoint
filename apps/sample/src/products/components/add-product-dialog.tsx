"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { SaveMark } from "@/components/save-mark";
import { categories } from "@/data/products";
import { useSaveState } from "@/hooks/use-save-state";
import { tellProductAdded } from "@/products/lib/product-added";
import { saveProduct } from "@/products/lib/product-api";
import { productProblems, type ProductDraft } from "@/products/lib/product-form";
import { announce } from "@/shell/lib/notice";

const empty: ProductDraft = { name: "", price: "", category: "", stock: "" };

// The add-product form in a Base UI dialog, checked as it is typed (D-039).
export function AddProductDialog() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ProductDraft>(empty);
  const [shown, setShown] = useState<Partial<Record<keyof ProductDraft, boolean>>>({});
  const [finished, setFinished] = useState<Partial<Record<keyof ProductDraft, boolean>>>({});
  const { state, run } = useSaveState();
  const problems = productProblems(draft, false);
  const finalProblems = productProblems(draft, true);

  const field = (key: keyof ProductDraft) => ({
    value: draft[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setDraft({ ...draft, [key]: e.target.value }); setShown({ ...shown, [key]: true }); },
    onBlur: () => setFinished({ ...finished, [key]: true }),
  });
  const problemOf = (key: keyof ProductDraft) => (shown[key] ? (finished[key] ? finalProblems[key] : problems[key]) : undefined);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setShown({ name: true, price: true, category: true, stock: true });
    setFinished({ name: true, price: true, category: true, stock: true });
    if (Object.keys(finalProblems).length > 0 || !draft.category) return;
    const category = draft.category;
    void run(async () => {
      const saved = await saveProduct({ name: draft.name.trim(), price: Number(draft.price), category, stock: Number(draft.stock) });
      tellProductAdded(saved);
      announce(`${saved.name} added to the shop.`);
      setOpen(false);
      setDraft(empty);
      setShown({});
      setFinished({});
    });
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="button-main"><Plus aria-hidden className="size-4" />Add product</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-ink/30" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 max-h-[85vh] w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl bg-surface p-6 shadow-xl outline-none">
          <form onSubmit={submit} noValidate className="flex flex-col gap-4 text-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Dialog.Title className="text-xl font-semibold text-ink">Add a product</Dialog.Title>
                <Dialog.Description className="mt-1 text-text">It shows in the shop as soon as it is added.</Dialog.Description>
              </div>
              <Dialog.Close className="icon-button -m-2" aria-label="Close" title="Close"><X aria-hidden className="size-4" /></Dialog.Close>
            </div>
            <label className="flex flex-col gap-1.5">
              <span className="font-medium text-ink">Name</span>
              <input className="field" autoComplete="off" {...field("name")} />
              {problemOf("name") ? <span className="text-xs text-bad">{problemOf("name")}</span> : null}
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="font-medium text-ink">Price, in dollars</span>
                <input className="field" inputMode="decimal" {...field("price")} />
                {problemOf("price") ? <span className="text-xs text-bad">{problemOf("price")}</span> : null}
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-medium text-ink">In stock</span>
                <input className="field" inputMode="numeric" {...field("stock")} />
                {problemOf("stock") ? <span className="text-xs text-bad">{problemOf("stock")}</span> : null}
              </label>
            </div>
            <label className="flex flex-col gap-1.5">
              <span className="font-medium text-ink">Category</span>
              <select className="field" {...field("category")}>
                <option value="">Choose a category</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              {problemOf("category") ? <span className="text-xs text-bad">{problemOf("category")}</span> : null}
            </label>
            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <SaveMark state={state} />
              <Dialog.Close className="button-plain" type="button">Cancel</Dialog.Close>
              <button type="submit" className="button-main" disabled={state.kind === "saving"}>Add product</button>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
