"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { recordPage } from "@/navigation/lib/page-trail";

export function PageTrailRecorder() {
  const path = usePathname();
  useEffect(() => recordPage(path), [path]);
  return null;
}
