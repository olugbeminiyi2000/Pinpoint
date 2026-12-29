"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { onNotice, type Notice } from "@/shell/lib/notice";

// Messages sit in the browser's top layer as a manual popover, above every dialog. Each has a
// close button; a good one clears after about 8 seconds, a bad one stays until closed (D-039).
export function NoticeHost() {
  const box = useRef<HTMLDivElement>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => onNotice(setNotice), []);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (notice) {
      if (el.matches(":popover-open")) el.hidePopover();
      el.showPopover();
    } else if (el.matches(":popover-open")) el.hidePopover();
    if (notice?.tone !== "good") return;
    const timer = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(timer);
  }, [notice]);

  return (
    <div
      ref={box}
      popover="manual"
      role={notice?.tone === "bad" ? "alert" : "status"}
      className="fixed inset-auto right-4 bottom-4 m-0 w-[min(24rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-0 text-sm shadow-lg"
    >
      {notice ? (
        <div className="flex items-start gap-3 p-4">
          <p className={`flex-1 ${notice.tone === "bad" ? "text-bad" : "text-ink"}`}>{notice.message}</p>
          <button type="button" className="icon-button -m-2" title="Close" aria-label="Close message" onClick={() => setNotice(null)}>
            <X aria-hidden className="size-4" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
