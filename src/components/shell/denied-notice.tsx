"use client";

import { useSearchParams } from "next/navigation";

export function DeniedNotice() {
  if (!useSearchParams().get("denied")) return null;
  return (
    <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
      Your role doesn&apos;t have access to that page.
    </p>
  );
}
