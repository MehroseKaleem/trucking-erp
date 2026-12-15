"use client";

import { createContext, useContext } from "react";
import { labelOf, type ListKind, type Lists } from "@/lib/list-kinds";

const Ctx = createContext<{ lists: Lists; hosEnabled: boolean } | null>(null);

export function AppSettingsProvider({ lists, hosEnabled, children }: { lists: Lists; hosEnabled: boolean; children: React.ReactNode }) {
  return <Ctx.Provider value={{ lists, hosEnabled }}>{children}</Ctx.Provider>;
}

export function useLists(): Lists {
  return useContext(Ctx)?.lists ?? ({} as Lists);
}

/** Active options of a list, plus `keep` (the current value) so old records still show their value. */
export function useOptions(kind: ListKind, keep?: string | null) {
  const lists = useLists();
  const all = lists[kind] ?? [];
  return all.filter((o) => o.active || o.code === keep);
}

export function useLabel() {
  const lists = useLists();
  return (kind: ListKind, code: string | null | undefined) => labelOf(lists, kind, code);
}

/** False when the Admin turned the hours-of-service clock off. */
export function useHosEnabled(): boolean {
  return useContext(Ctx)?.hosEnabled ?? true;
}

/** Inline label for a list code, e.g. <ListLabel kind="EQUIPMENT_TYPE" code="BOX_TRUCK" /> → "Box Truck". */
export function ListLabel({ kind, code }: { kind: ListKind; code: string | null | undefined }) {
  const label = useLabel();
  return <>{label(kind, code)}</>;
}
