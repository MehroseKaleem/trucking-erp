// US federal holidays (observed dates) for the payment calendar.
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
function nthWeekday(y: number, m: number, weekday: number, n: number) {
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
}
function lastWeekday(y: number, m: number, weekday: number) {
  const last = new Date(Date.UTC(y, m, 0));
  return last.getUTCDate() - ((last.getUTCDay() - weekday + 7) % 7);
}
function observed(y: number, m: number, d: number) {
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const dt = new Date(Date.UTC(y, m - 1, d + (dow === 6 ? -1 : dow === 0 ? 1 : 0)));
  return dt.toISOString().slice(0, 10);
}
export function usHolidays(y: number): { date: string; name: string }[] {
  return [
    { date: observed(y, 1, 1), name: "New Year's Day" },
    { date: iso(y, 1, nthWeekday(y, 1, 1, 3)), name: "Martin Luther King Jr. Day" },
    { date: iso(y, 2, nthWeekday(y, 2, 1, 3)), name: "Presidents' Day" },
    { date: iso(y, 5, lastWeekday(y, 5, 1)), name: "Memorial Day" },
    { date: observed(y, 6, 19), name: "Juneteenth" },
    { date: observed(y, 7, 4), name: "Independence Day" },
    { date: iso(y, 9, nthWeekday(y, 9, 1, 1)), name: "Labor Day" },
    { date: iso(y, 10, nthWeekday(y, 10, 1, 2)), name: "Columbus Day" },
    { date: observed(y, 11, 11), name: "Veterans Day" },
    { date: iso(y, 11, nthWeekday(y, 11, 4, 4)), name: "Thanksgiving Day" },
    { date: observed(y, 12, 25), name: "Christmas Day" },
  ];
}
