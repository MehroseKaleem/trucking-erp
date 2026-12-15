"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "./modal";
import { Field, NativeSelect, TextInput } from "./form";
import { Button } from "@/components/ui/button";
import { todayInCompanyTz } from "@/lib/dates";
import type { PaymentInput } from "@/app/actions/payroll";

type Result = { ok: true; message?: string } | { ok: false; error: string };

/** Confirm a driver payout: date, method and reference (auto-generated if blank). */
export function PayDialog({
  title,
  summary,
  amountLabel,
  onPay,
  onClose,
}: {
  title: string;
  summary: React.ReactNode;
  amountLabel: string;
  onPay: (p: PaymentInput) => Promise<Result>;
  onClose: () => void;
}) {
  const [p, setP] = useState<PaymentInput>({ paidOn: todayInCompanyTz(), method: "DIRECT_DEPOSIT", reference: "" });
  const [pending, start] = useTransition();
  const go = () =>
    start(async () => {
      const res = await onPay(p);
      if (res.ok) {
        toast.success(res.message);
        onClose();
      } else toast.error(res.error);
    });

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={title}
      size="md"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={onClose}>Cancel</Button>
          <Button className="h-10 bg-emerald-600 px-5 hover:bg-emerald-700" disabled={pending} onClick={go}>
            {pending && <Loader2 className="animate-spin" />} Pay {amountLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-lg bg-slate-50 p-4 text-sm text-slate-700">{summary}</div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Payment Date" required>
            <TextInput type="date" max={todayInCompanyTz()} value={p.paidOn} onChange={(e) => setP({ ...p, paidOn: e.target.value })} />
          </Field>
          <Field label="Method">
            <NativeSelect value={p.method} onChange={(e) => setP({ ...p, method: e.target.value as PaymentInput["method"] })}>
              <option value="DIRECT_DEPOSIT">Direct Deposit</option>
              <option value="ACH">ACH</option>
              <option value="CHECK">Check</option>
              <option value="CASH">Cash</option>
              <option value="ZELLE">Zelle</option>
            </NativeSelect>
          </Field>
          <Field label="Reference" hint="Blank = auto-generate">
            <TextInput className="font-mono" value={p.reference} onChange={(e) => setP({ ...p, reference: e.target.value })} placeholder={p.method === "CHECK" ? "Check #" : "Auto"} />
          </Field>
        </div>
        <p className="text-xs text-slate-500">Once paid, these records are read-only. Corrections are made with a new adjustment entry.</p>
      </div>
    </Modal>
  );
}
