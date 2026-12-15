// All money is stored as whole cents. Percentages are basis points (bps).

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function formatMoney(cents: number): string {
  return usd.format(cents / 100);
}

/** "-$445.50" style for deductions; zero renders as "-$0.00" like the ledger views. */
export function formatDeduction(cents: number): string {
  return "-" + usd.format(Math.abs(cents) / 100);
}

/** Parse a user-entered dollar amount ("1,250.5", "$90") into cents. Returns NaN if invalid. */
export function dollarsToCents(input: string | number): number {
  const n = typeof input === "number" ? input : Number(String(input).replace(/[$,\s]/g, ""));
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n * 100);
}

export function centsToDollarsInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function formatBps(bps: number): string {
  const pct = bps / 100;
  return `${Number.isInteger(pct) ? pct : pct.toFixed(2).replace(/0$/, "")}%`;
}

export function formatPerMile(cents: number, miles: number): string {
  if (!miles) return "$0.00/mi";
  return `${usd.format(cents / miles / 100)}/mi`;
}

export function formatNumber(n: number, digits = 0): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
