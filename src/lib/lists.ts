import "server-only";
import { cache } from "react";
import { db } from "./db";
import { LIST_KINDS, type ListKind, type Lists } from "./list-kinds";

/** Every office-editable list, cached per request. */
export const getLists = cache(async (): Promise<Lists> => {
  const rows = await db.listItem.findMany({ orderBy: [{ kind: "asc" }, { sortOrder: "asc" }, { label: "asc" }] });
  const out = Object.fromEntries(Object.keys(LIST_KINDS).map((k) => [k, []])) as unknown as Lists;
  for (const r of rows) {
    if (r.kind in LIST_KINDS) out[r.kind as ListKind].push({ code: r.code, label: r.label, active: r.active, system: r.system });
  }
  return out;
});

/** Codes allowed for a list (active ones, plus `keep` so editing an old record never fails). */
export async function allowedCodes(kind: ListKind, keep?: string | null): Promise<Set<string>> {
  const lists = await getLists();
  const s = new Set(lists[kind].filter((o) => o.active).map((o) => o.code));
  if (keep) s.add(keep);
  return s;
}
