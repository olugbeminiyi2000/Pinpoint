"use client";

import { useEffect, useRef, useState } from "react";
import { SaveMark } from "@/components/save-mark";
import type { Order } from "@/data/orders";
import { useSaveState } from "@/hooks/use-save-state";
import { formatMoney } from "@/lib/format";
import { changeStatus } from "@/orders/lib/order-api";
import { refundProblems, refundReasons, type RefundDraft } from "@/orders/lib/refund-form";
import { announce } from "@/shell/lib/notice";

// The refund confirmation uses the browser's own modal dialog (showModal), in the top layer.
export function RefundDialog({ order, onClose, onRefunded }: { order: Order | null; onClose: () => void; onRefunded: (order: Order) => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<RefundDraft>({ reason: "", note: "" });
  const [touched, setTouched] = useState(false);
  const { state, run } = useSaveState();
  const problems = refundProblems(draft);
  const blocked = Object.keys(problems).length > 0;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (order && !el.open) {
      setDraft({ reason: "", note: "" });
      setTouched(false);
      el.showModal();
    } else if (!order && el.open) el.close();
  }, [order]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!order || blocked) return;
    void run(async () => {
      const refunded = await changeStatus(order.id, "Refunded");
      onRefunded(refunded);
      announce(`Order ${order.id} refunded: ${formatMoney(order.total)} goes back to ${order.customer}.`);
      onClose();
    });
  };

  return (
    <dialog ref={box} onClose={onClose} aria-labelledby="refund-title" className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl bg-surface p-0 text-sm text-ink shadow-xl backdrop:bg-ink/30">
      {order ? (
        <form onSubmit={submit} className="flex flex-col gap-4 p-6" noValidate>
          <div>
            <h2 id="refund-title" className="text-xl font-semibold">Refund order {order.id}?</h2>
            <p className="mt-1 text-text">{formatMoney(order.total)} goes back to {order.customer}. This cannot be undone.</p>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="font-medium">Why is it refunded?</span>
            <select className="field" value={draft.reason} onChange={(e) => { setTouched(true); setDraft({ ...draft, reason: e.target.value as RefundDraft["reason"] }); }}>
              <option value="">Choose a reason</option>
              {refundReasons.map((reason) => <option key={reason} value={reason}>{reason}</option>)}
            </select>
            {touched && problems.reason ? <span className="text-xs text-bad">{problems.reason}</span> : null}
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-medium">Note for the customer{draft.reason === "Something else" ? "" : " (if you want one)"}</span>
            <textarea className="field min-h-20 py-2" value={draft.note} onChange={(e) => { setTouched(true); setDraft({ ...draft, note: e.target.value }); }} />
            {touched && problems.note ? <span className="text-xs text-bad">{problems.note}</span> : null}
          </label>
          <div className="flex flex-wrap items-center justify-end gap-3">
            <SaveMark state={state} />
            <button type="button" className="button-plain" onClick={onClose}>Keep the order</button>
            <button type="submit" className="button bg-bad text-white hover:opacity-90" disabled={state.kind === "saving"}>Refund {formatMoney(order.total)}</button>
          </div>
        </form>
      ) : null}
    </dialog>
  );
}
