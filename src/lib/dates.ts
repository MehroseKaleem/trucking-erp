import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { differenceInCalendarDays } from "date-fns";

// Company local time zone. All dates are displayed in this zone.
export const COMPANY_TZ = process.env.NEXT_PUBLIC_COMPANY_TZ || "America/Chicago";

export function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  return formatInTimeZone(new Date(d), COMPANY_TZ, "MM/dd/yyyy");
}

/** For @db.Date columns (stored at UTC midnight) — format without shifting the day. */
export function fmtDay(d: Date | string | null | undefined): string {
  if (!d) return "—";
  return formatInTimeZone(new Date(d), "UTC", "MM/dd/yyyy");
}

export function fmtDateTime(d: Date | string | null | undefined): string {
  if (!d) return "—";
  return formatInTimeZone(new Date(d), COMPANY_TZ, "MM/dd/yyyy h:mm a");
}

export function fmtShortDay(d: Date | string): string {
  return formatInTimeZone(new Date(d), COMPANY_TZ, "EEE MM/dd");
}

/** Value for <input type="datetime-local"> in company time. */
export function toDateTimeInput(d: Date | string | null | undefined): string {
  if (!d) return "";
  return formatInTimeZone(new Date(d), COMPANY_TZ, "yyyy-MM-dd'T'HH:mm");
}

/** Parse <input type="datetime-local"> value entered in company time. */
export function fromDateTimeInput(v: string): Date {
  return fromZonedTime(v, COMPANY_TZ);
}

/** Value for <input type="date"> from a @db.Date column. */
export function toDateInput(d: Date | string | null | undefined): string {
  if (!d) return "";
  return formatInTimeZone(new Date(d), "UTC", "yyyy-MM-dd");
}

/** Parse <input type="date"> into a UTC-midnight Date for @db.Date columns. */
export function fromDateInput(v: string): Date {
  return new Date(`${v}T00:00:00.000Z`);
}

export function todayInCompanyTz(): string {
  return formatInTimeZone(new Date(), COMPANY_TZ, "yyyy-MM-dd");
}

/** Days from today (company tz) until a @db.Date. Negative = expired. */
export function daysUntil(d: Date | string): number {
  const today = fromDateInput(todayInCompanyTz());
  return differenceInCalendarDays(new Date(d), today);
}

/** Expiry label + tone used across compliance columns. */
export function expiryStatus(d: Date | string | null | undefined): { label: string; tone: "ok" | "warn" | "bad" } {
  if (!d) return { label: "Not on file", tone: "warn" };
  const days = daysUntil(d);
  if (days < 0) return { label: `Expired ${-days}d ago`, tone: "bad" };
  if (days <= 30) return { label: `Expires in ${days}d`, tone: "warn" };
  return { label: `Valid (${days}d left)`, tone: "ok" };
}

/** "yyyy-MM" of an instant in company time. */
export function monthOf(d: Date | string): string {
  return formatInTimeZone(new Date(d), COMPANY_TZ, "yyyy-MM");
}

/** Stop appointment: "10/22/2026 6:00 AM", or just "10/22/2026" when no time was given. */
export function fmtAppt(s: { appointmentAt: Date | string | null; hasTime?: boolean | null } | null | undefined): string {
  if (!s?.appointmentAt) return "No date yet";
  return s.hasTime === false ? fmtDate(s.appointmentAt) : fmtDateTime(s.appointmentAt);
}

/** Split an appointment into <input type="date"> / <input type="time"> values (company time). */
export function apptToInputs(s: { appointmentAt: Date | string | null; hasTime?: boolean | null }): { date: string; time: string } {
  if (!s.appointmentAt) return { date: "", time: "" };
  const d = new Date(s.appointmentAt);
  return {
    date: formatInTimeZone(d, COMPANY_TZ, "yyyy-MM-dd"),
    time: s.hasTime === false ? "" : formatInTimeZone(d, COMPANY_TZ, "HH:mm"),
  };
}
