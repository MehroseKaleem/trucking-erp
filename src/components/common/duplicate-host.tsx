"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CopyCheck } from "lucide-react";
import { Modal } from "./modal";
import { Field, TextArea } from "./form";
import { Button } from "@/components/ui/button";

export type DuplicateHit = { message: string; href?: string; entityType: string; entityId: string };

type Ask = { hit: DuplicateHit; resolve: (reason: string | null) => void };
let listener: ((a: Ask) => void) | null = null;

/** Show "already saved — open it, or save anyway?". Resolves the reason, or null when cancelled / opened. */
export function askDuplicate(hit: DuplicateHit): Promise<string | null> {
  return new Promise((resolve) => {
    if (!listener) return resolve(null);
    listener({ hit, resolve });
  });
}

type Result = { ok: boolean; error?: string; duplicate?: DuplicateHit; [k: string]: unknown };

/** Run an action; if it reports a duplicate, ask the person and re-run with their "Save anyway" reason. */
export async function withDuplicateCheck<R extends Result>(run: (reason?: string) => Promise<R>): Promise<R | null> {
  const res = await run();
  if (res.ok || !res.duplicate) return res;
  const reason = await askDuplicate(res.duplicate);
  if (!reason) return null;
  return run(reason);
}

export function DuplicateHost() {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [reason, setReason] = useState("");
  const router = useRouter();

  useEffect(() => {
    listener = (a) => {
      setReason("");
      setAsk(a);
    };
    return () => {
      listener = null;
    };
  }, []);

  if (!ask) return null;
  const close = (r: string | null) => {
    ask.resolve(r);
    setAsk(null);
  };

  return (
    <Modal
      open
      onOpenChange={(o) => !o && close(null)}
      title="This may already be saved"
      size="md"
      footer={
        <>
          <Button variant="outline" className="h-10 px-5" onClick={() => close(null)}>Cancel</Button>
          {ask.hit.href && (
            <Button
              variant="outline"
              className="h-10 px-5"
              onClick={() => {
                close(null);
                router.push(ask.hit.href!);
              }}
            >
              Open the existing one
            </Button>
          )}
          <Button className="h-10 px-5" disabled={reason.trim().length < 3} onClick={() => close(reason.trim())}>
            Save anyway
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <CopyCheck className="mt-0.5 size-5 shrink-0" />
          <p>{ask.hit.message}</p>
        </div>
        <Field label="Reason for saving anyway" hint="Kept in the Audit Log. At least 3 characters.">
          <TextArea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Example: second advance approved by Marcus" />
        </Field>
      </div>
    </Modal>
  );
}
