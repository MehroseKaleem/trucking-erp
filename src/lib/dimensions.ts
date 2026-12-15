// Sizes are stored as whole inches. People can type 26 ft 2 in, 26'2", 26.17 ft, 314 in, or 26-2.

/** Parse a typed size into whole inches. Empty → null. Invalid → NaN. A bare number means feet. */
export function parseLength(input: string | null | undefined): number | null {
  const raw = String(input ?? "").trim().toLowerCase();
  if (!raw) return null;
  const s = raw.replace(/[’′]/g, "'").replace(/[”″]/g, '"').replace(/\s+/g, " ");
  let m: RegExpMatchArray | null;
  // 26 ft 2 in · 26' 2" · 26ft2in · 26 feet 2 inches · 26-2
  if ((m = s.match(/^(\d+(?:\.\d+)?)\s*(?:'|ft\.?|feet|foot)\s*,?\s*(\d+(?:\.\d+)?)\s*(?:"|in\.?|inch|inches|'')?$/))) {
    return Math.round(Number(m[1]) * 12 + Number(m[2]));
  }
  if ((m = s.match(/^(\d+)\s*-\s*(\d+(?:\.\d+)?)$/))) return Math.round(Number(m[1]) * 12 + Number(m[2]));
  // 26.17 ft · 26'
  if ((m = s.match(/^(\d+(?:\.\d+)?)\s*(?:'|ft\.?|feet|foot)$/))) return Math.round(Number(m[1]) * 12);
  // 314 in · 314"
  if ((m = s.match(/^(\d+(?:\.\d+)?)\s*(?:"|in\.?|inch|inches|'')$/))) return Math.round(Number(m[1]));
  // bare number = feet
  if ((m = s.match(/^(\d+(?:\.\d+)?)$/))) return Math.round(Number(m[1]) * 12);
  return NaN;
}

/** 314 → 26' 2" */
export function formatLength(inches: number | null | undefined): string {
  if (inches == null) return "—";
  const ft = Math.floor(inches / 12);
  const inch = inches - ft * 12;
  return `${ft}’ ${inch}”`;
}

/** Value to put back into an input box. */
export function lengthInput(inches: number | null | undefined): string {
  if (inches == null) return "";
  const ft = Math.floor(inches / 12);
  return `${ft} ft ${inches - ft * 12} in`;
}

export type InsideSize = {
  insideLengthIn: number | null; insideWidthIn: number | null; insideHeightIn: number | null;
  rearDoorWidthIn: number | null; rearDoorHeightIn: number | null;
  sideDoorWidthIn?: number | null; sideDoorHeightIn?: number | null;
  liftgateCapacityLbs: number | null; maxPayloadLbs: number | null;
  equipment?: { item: string; count: number }[];
};
export type Cargo = { cargoLengthIn: number | null; cargoWidthIn: number | null; cargoHeightIn: number | null; needsLiftgate: boolean; weightLbs: number };

/** Warnings when a load does not fit the truck. Example: "Load is too tall for Unit 572". */
export function fitWarnings(unit: string, truck: InsideSize & { truckType: string }, cargo: Cargo): string[] {
  if (truck.truckType === "TRACTOR") return [];
  const out: string[] = [];
  const over = (need: number | null, have: number | null) => need != null && have != null && need > have;
  const doorH = truck.rearDoorHeightIn ?? truck.insideHeightIn;
  const doorW = truck.rearDoorWidthIn ?? truck.insideWidthIn;
  if (over(cargo.cargoHeightIn, truck.insideHeightIn) || over(cargo.cargoHeightIn, doorH)) {
    out.push(`Load is too tall for Unit ${unit} (needs ${formatLength(cargo.cargoHeightIn)}, truck is ${formatLength(Math.min(truck.insideHeightIn ?? Infinity, doorH ?? Infinity))} inside/door).`);
  }
  if (over(cargo.cargoWidthIn, truck.insideWidthIn) || over(cargo.cargoWidthIn, doorW)) {
    out.push(`Load is too wide for Unit ${unit} (needs ${formatLength(cargo.cargoWidthIn)}, truck is ${formatLength(Math.min(truck.insideWidthIn ?? Infinity, doorW ?? Infinity))}).`);
  }
  if (over(cargo.cargoLengthIn, truck.insideLengthIn)) {
    out.push(`Load is too long for Unit ${unit} (needs ${formatLength(cargo.cargoLengthIn)}, truck is ${formatLength(truck.insideLengthIn)}).`);
  }
  if (truck.maxPayloadLbs && cargo.weightLbs > truck.maxPayloadLbs) {
    out.push(`Load is too heavy for Unit ${unit} (${cargo.weightLbs.toLocaleString()} lbs, max payload ${truck.maxPayloadLbs.toLocaleString()} lbs).`);
  }
  const hasLiftgate = !!truck.liftgateCapacityLbs || !!truck.equipment?.some((e) => e.item === "LIFTGATE" && e.count > 0);
  if (cargo.needsLiftgate && !hasLiftgate) out.push(`Load needs a liftgate, but Unit ${unit} has none.`);
  return out;
}
