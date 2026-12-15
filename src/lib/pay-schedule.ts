// Pay weeks run Monday–Sunday. A load's pay week is the week of its pickup date.
// Drivers are paid one week behind: on the Wednesday 10 days after the week ends.
// Dispatchers are paid for the week just worked, on the next Wednesday (3 days after it ends).
import { formatInTimeZone } from "date-fns-tz";
import { COMPANY_TZ } from "./dates";

const DAY = 86400000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (s: string) => new Date(`${s}T00:00:00.000Z`);

/** Monday (yyyy-MM-dd) of the week holding this calendar day. */
export function weekStartOf(day: string): string {
  const d = utc(day);
  const dow = d.getUTCDay(); // 0 = Sun
  const back = dow === 0 ? 6 : dow - 1;
  return iso(new Date(d.getTime() - back * DAY));
}

export function addDaysStr(day: string, n: number): string {
  return iso(new Date(utc(day).getTime() + n * DAY));
}

/** Pay week of a load = the Mon–Sun week of its pickup (company time). */
export function payWeekOf(pickup: Date | string): { start: string; end: string } {
  const day = formatInTimeZone(new Date(pickup), COMPANY_TZ, "yyyy-MM-dd");
  const start = weekStartOf(day);
  return { start, end: addDaysStr(start, 6) };
}

export function driverPayDate(weekStart: string, lagDays = 10): string {
  return addDaysStr(weekStart, 6 + lagDays);
}
export function dispatcherPayDate(weekStart: string, lagDays = 3): string {
  return addDaysStr(weekStart, 6 + lagDays);
}
/** Monthly contractors: paid once a month, on the 1st of the next month. */
export function monthlyPayDate(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

/** Settlement number = initials + pay date. Carl W. Brown paid 11/16/26 → CWB111626. */
export function statementNumber(name: string, payDate: string): string {
  const initials = name
    .replace(/[^A-Za-z\s.'-]/g, " ")
    .split(/[\s.]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase())
    .join("")
    .slice(0, 4) || "X";
  const [y, m, d] = payDate.split("-");
  return `${initials}${m}${d}${y.slice(2)}`;
}

export const PAYEE_LABEL = { DRIVER: "Driver", DISPATCHER: "Dispatcher", CONTRACTOR: "Contractor" } as const;
export type PayeeType = keyof typeof PAYEE_LABEL;

export const LINE_KIND_LABEL: Record<string, string> = {
  LOAD: "Load", EXTRA: "Extra pay", BONUS: "Bonus", REIMBURSEMENT: "Reimbursement", ADVANCE_REPAYMENT: "Cash advance repayment",
  DEDUCTION: "Deduction", HOURS: "Hours", FLAT: "Flat amount", COMMISSION: "Commission",
};

/** Lines that are earnings (count as pay in Reports / P&L). Reimbursements are company costs; advances are money lent. */
export const EARNING_KINDS = new Set(["LOAD", "EXTRA", "BONUS", "HOURS", "FLAT", "COMMISSION", "DEDUCTION"]);
