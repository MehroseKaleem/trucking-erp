// Lists the office can change in Settings → Lists (no developer needed).
export const LIST_KINDS = {
  TRUCK_TYPE: "Truck types",
  TRAILER_TYPE: "Trailer types",
  EQUIPMENT_TYPE: "Equipment types (loads)",
  TRUCK_EQUIPMENT: "Equipment carried inside trucks",
  PAY_TYPE: "Pay types",
  EXPENSE_CATEGORY: "Expense categories",
  DQ_ITEM: "DQ checklist items",
  DOC_CATEGORY: "Document categories",
} as const;
export type ListKind = keyof typeof LIST_KINDS;

export type ListOption = { code: string; label: string; active: boolean; system: boolean };
export type Lists = Record<ListKind, ListOption[]>;

/** Label for a code, falling back to a readable version of the code itself. */
export function labelOf(lists: Partial<Lists> | undefined, kind: ListKind, code: string | null | undefined): string {
  if (!code) return "—";
  const hit = lists?.[kind]?.find((o) => o.code === code);
  if (hit) return hit.label;
  return code.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Turn a new label into a stable code: "Box Truck" → "BOX_TRUCK". */
export function toCode(label: string): string {
  return label.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 60) || "ITEM";
}

/** Truck types that carry their own inside measurements (anything that is not a tractor). */
export const isBoxType = (truckType: string) => truckType !== "TRACTOR";
