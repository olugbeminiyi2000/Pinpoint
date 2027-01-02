"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { readTrail } from "@/navigation/lib/page-trail";

export function BackButton() {
  const router = useRouter();
  const [can, setCan] = useState(false);
  useEffect(() => setCan(readTrail().length > 1), []);
  if (!can) return null;
  return (
    <button type="button" onClick={() => router.back()} className="inline-flex items-center gap-1 rounded-md pr-2 text-sm font-medium text-ink hover:text-brand">
      <ArrowLeft aria-hidden className="size-4" />Back
    </button>
  );
}
