// A list a form gathers one entry at a time (D-103): the addresses an app runs at, its shared
// folders. Each entry is checked with the server's own schema as it is typed, once its box has been
// left or Add pressed; an entry typed but not yet added counts when the form is sent.
import { useState } from "react";
import type * as z from "zod/mini";
import { sentence } from "./use-form";

export function useList(itemSchema: z.ZodMiniType<string>, initial: readonly string[]) {
  const [items, setItems] = useState<string[]>([...initial]);
  const [draft, setDraft] = useState("");
  const [checked, setChecked] = useState(false);
  const typed = draft.trim();
  const parsed = itemSchema.safeParse(draft);
  const wrong = !typed ? null : !parsed.success ? sentence(parsed.error.issues[0]?.message ?? "this is not right") : items.includes(typed) ? "This is in the list already." : null;

  const add = (): boolean => {
    setChecked(true);
    if (!typed || wrong) return false;
    setItems((list) => [...list, typed]);
    setDraft("");
    setChecked(false);
    return true;
  };

  // On sending the form: the list, with an entry still in the box added; null when that entry is wrong.
  const take = (): string[] | null => {
    if (!typed) return items;
    setChecked(true);
    if (wrong) return null;
    const all = [...items, typed];
    setItems(all);
    setDraft("");
    setChecked(false);
    return all;
  };

  return {
    items,
    draft,
    error: checked ? wrong : null,
    setDraft,
    add,
    take,
    remove: (item: string) => setItems((list) => list.filter((one) => one !== item)),
    leave: () => setChecked(Boolean(typed)),
    reset: (next: readonly string[]) => {
      setItems([...next]);
      setDraft("");
      setChecked(false);
    },
  };
}

export type ListState = ReturnType<typeof useList>;
