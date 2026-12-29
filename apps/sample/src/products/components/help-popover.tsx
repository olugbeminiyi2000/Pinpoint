"use client";

import { CircleHelp } from "lucide-react";

// A note in the browser's own popover (popover="auto"): it closes on Esc or a click outside.
export function HelpPopover() {
  return (
    <>
      <button type="button" popoverTarget="stock-help" className="button-plain">
        <CircleHelp aria-hidden className="size-4" />How stock works
      </button>
      <div id="stock-help" popover="auto" className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-5 text-sm text-ink shadow-xl">
        <p className="card-title">How stock works</p>
        <p className="mt-2 text-text">Stock is the count in the store room. It goes down when an order is packed and back up when a refunded item returns.</p>
        <p className="mt-2 text-text">Under 10 left shows as low, so it can be ordered in before it runs out.</p>
      </div>
    </>
  );
}
