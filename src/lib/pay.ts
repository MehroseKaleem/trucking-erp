import type { PayMethod } from "@prisma/client";
import { formatBps, formatMoney } from "./money";

export type PayTerms = { payMethod: PayMethod; payRate: number };
export type LoadMiles = { loadedMiles: number; totalMiles: number; rateCents: number; extrasCents?: number | null };

/** The load's total = line-haul rate + extra pay (detention, layover, lumper, TONU, extra stop). */
export function loadTotalCents(l: { rateCents: number; extrasCents?: number | null }): number {
  return l.rateCents + (l.extrasCents ?? 0);
}

/** Miles the driver is paid on under the given pay method. */
export function payableMiles(method: PayMethod, load: LoadMiles): number {
  return method === "PER_TOTAL_MILE" ? load.totalMiles : load.loadedMiles;
}

/**
 * Driver gross pay in cents.
 * Per-mile: miles × rate per mile, rounded to the cent. Percent: share of the customer rate.
 */
export function driverGrossCents(terms: PayTerms, load: LoadMiles): number {
  switch (terms.payMethod) {
    case "PER_LOADED_MILE":
    case "PER_TOTAL_MILE":
      return Math.round(payableMiles(terms.payMethod, load) * terms.payRate);
    case "PERCENT_GROSS":
      // Extra pay on a load is part of its total, so the driver gets their % of it too.
      return Math.round((loadTotalCents(load) * terms.payRate) / 10000);
    case "FLAT_PER_LOAD":
      return terms.payRate;
  }
}

/**
 * Net load pay. Premier never takes fuel, insurance, escrow or other expenses out of driver pay —
 * the only thing taken back is a cash advance, on the pay statement.
 */
export function driverNetCents(grossCents: number): number {
  return grossCents;
}

/** Margin = customer rate minus driver gross pay. */
export function marginCents(rateCents: number, grossCents: number): number {
  return rateCents - grossCents;
}

/** Customer rate per mile in cents (on total miles). */
export function ratePerMileCents(rateCents: number, miles: number): number {
  return miles > 0 ? rateCents / miles : 0;
}

/** Hours-of-service planning settings (editable in Settings; defaults are the spec's demo assumption). */
export type HosConfig = { planningMph: number; maxHours: number };
export const DEFAULT_HOS: HosConfig = { planningMph: 55, maxHours: 11 };

/** Hours needed for a load: the smaller of max hours or miles ÷ planning speed. */
export function hoursNeeded(miles: number, cfg: HosConfig = DEFAULT_HOS): number {
  return Math.min(cfg.maxHours, miles / cfg.planningMph);
}

/** Warn (never block) when the driver's hours left are below the hours needed. */
export function hosWarning(hoursLeft: number, miles: number, cfg: HosConfig = DEFAULT_HOS): string | null {
  const need = hoursNeeded(miles, cfg);
  if (hoursLeft < need) {
    return `Driver has ${hoursLeft.toFixed(1)} hrs left; this trip needs about ${need.toFixed(1)} hrs of driving.`;
  }
  return null;
}

export function payTermsLabel(terms: PayTerms): { main: string; sub: string } {
  switch (terms.payMethod) {
    case "PER_LOADED_MILE":
      return { main: `${formatMoney(terms.payRate)} / loaded mi`, sub: "Per Loaded Mile" };
    case "PER_TOTAL_MILE":
      return { main: `${formatMoney(terms.payRate)} / total mi`, sub: "Per Total Mile" };
    case "PERCENT_GROSS":
      return { main: `${formatBps(terms.payRate)} Gross`, sub: "Percent Gross" };
    case "FLAT_PER_LOAD":
      return { main: `${formatMoney(terms.payRate)} / load`, sub: "Flat Per Load" };
  }
}

export function payMethodShort(m: PayMethod): string {
  return { PER_LOADED_MILE: "per loaded mile", PER_TOTAL_MILE: "per total mile", PERCENT_GROSS: "% gross", FLAT_PER_LOAD: "flat per load" }[m];
}
