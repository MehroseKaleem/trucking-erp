"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import type { LoadStatus } from "@prisma/client";
import { changeLoadStatus, deleteLoad } from "@/app/actions/loads";

/** Status-change and delete helpers with toasts; `pendingId` tracks which load is busy. */
export function useLoadActions() {
  const [pending, start] = useTransition();

  const move = (loadId: string, to: LoadStatus, confirmText?: string) => {
    // Invoices are started on purpose (recipient, number and amount) in Accounting.
    if (to === "INVOICED") {
      window.location.href = `/accounting?invoice=${loadId}`;
      return;
    }
    if (confirmText && !window.confirm(confirmText)) return;
    start(async () => {
      const res = await changeLoadStatus(loadId, to);
      if (res.ok) toast.success(res.message);
      else toast.error(res.error);
    });
  };

  const remove = (loadId: string, loadNumber: string) => {
    if (!window.confirm(`Delete ${loadNumber}? This cannot be undone.`)) return;
    start(async () => {
      const res = await deleteLoad(loadId);
      if (res.ok) toast.success(res.message);
      else toast.error(res.error);
    });
  };

  return { pending, move, remove };
}

/** The single primary action shown for a load at each status. */
export const PRIMARY_ACTION: Partial<Record<LoadStatus, { to: LoadStatus; label: string; perm: "loads:status" | "ar:edit" }>> = {
  BOOKED: { to: "IN_TRANSIT", label: "Mark Picked Up", perm: "loads:status" },
  AT_PICKUP: { to: "IN_TRANSIT", label: "Mark Picked Up", perm: "loads:status" },
  IN_TRANSIT: { to: "DELIVERED", label: "Mark Delivered", perm: "loads:status" },
  DELIVERED: { to: "INVOICED", label: "Create Invoice", perm: "ar:edit" },
  INVOICED: { to: "PAID", label: "Record Pay", perm: "ar:edit" },
};
