import "server-only";
import { db } from "./db";
import type { MoneyLine } from "./ledger";

// Owners are optional. A line tied to a truck or trailer uses that unit's owners; a line with no unit uses the
// company ownership %. A line with no owner at all is "No owner assigned" — it still counts in the company P&L.
// Ownership history: each share has a start date (and an end date when it changed), so October uses October's %.

export const NO_OWNER = "__none__";

export type Share = { ownerId: string; bps: number };
type ShareRow = { scope: string; truckId: string | null; trailerId: string | null; ownerId: string; bps: number; category: string | null; effectiveFrom: Date; effectiveTo: Date | null };

export async function loadShares(): Promise<ShareRow[]> {
  return db.ownerShare.findMany({ select: { scope: true, truckId: true, trailerId: true, ownerId: true, bps: true, category: true, effectiveFrom: true, effectiveTo: true } });
}

/** Shares in force on a day for a unit (or the company), for a cost type. A per-category share overrides the default. */
export function sharesOn(rows: ShareRow[], target: { scope: "TRUCK" | "TRAILER" | "COMPANY"; id: string | null }, category: string | null, day: string): Share[] {
  const d = new Date(`${day}T00:00:00.000Z`);
  const inForce = rows.filter(
    (r) =>
      r.scope === target.scope &&
      (target.scope === "COMPANY" || (target.scope === "TRUCK" ? r.truckId === target.id : r.trailerId === target.id)) &&
      r.effectiveFrom <= d && (!r.effectiveTo || r.effectiveTo > d),
  );
  const specific = category ? inForce.filter((r) => r.category === category) : [];
  const use = specific.length ? specific : inForce.filter((r) => !r.category);
  return use.map((r) => ({ ownerId: r.ownerId, bps: r.bps }));
}

/** Split an amount by shares. Whatever the shares don't cover (or all of it, when there are none) is "No owner assigned". Parts always add up exactly. */
export function splitAmount(cents: number, shares: Share[]): Map<string, number> {
  const out = new Map<string, number>();
  const sum = shares.reduce((s, x) => s + x.bps, 0);
  // More than 100% entered by mistake: scale down so the parts never exceed the line.
  const scale = sum > 10000 ? 10000 / sum : 1;
  const total = Math.min(10000, sum);
  const parts = shares.map((s) => ({ id: s.ownerId, exact: (cents * s.bps * scale) / 10000 }));
  let given = 0;
  for (const p of parts) {
    const v = Math.round(p.exact);
    out.set(p.id, (out.get(p.id) ?? 0) + v);
    given += v;
  }
  const leftover = cents - given;
  if (total >= 10000) {
    // Rounding difference goes to the largest share.
    if (leftover !== 0 && parts.length) {
      const big = [...shares].sort((a, b) => b.bps - a.bps)[0]!.ownerId;
      out.set(big, (out.get(big) ?? 0) + leftover);
    }
  } else if (leftover !== 0) out.set(NO_OWNER, (out.get(NO_OWNER) ?? 0) + leftover);
  return out;
}

/** Owners of a money line: its truck, else its trailer, else the company %. */
export function lineShares(rows: ShareRow[], l: Pick<MoneyLine, "truckId" | "trailerId" | "category" | "date">): Share[] {
  if (l.truckId) return sharesOn(rows, { scope: "TRUCK", id: l.truckId }, l.category, l.date);
  if (l.trailerId) return sharesOn(rows, { scope: "TRAILER", id: l.trailerId }, l.category, l.date);
  return sharesOn(rows, { scope: "COMPANY", id: null }, l.category, l.date);
}

/** Warning text when a unit's owners don't add up to 100% (saving is still allowed). */
export function shareWarning(bpsList: number[]): string | null {
  if (!bpsList.length) return null;
  const sum = bpsList.reduce((s, b) => s + b, 0);
  return sum === 10000 ? null : `Owners add up to ${(sum / 100).toFixed(2).replace(/\.00$/, "")}%, not 100%. The rest shows as “No owner assigned”.`;
}
