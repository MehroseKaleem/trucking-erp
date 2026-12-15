import "server-only";

// In-memory sliding-window limiter for sign-in attempts (per email and per IP).
// Fine for one server process; use Redis/Upstash if the app runs on several instances.
const WINDOW_MS = 15 * 60 * 1000;
// 5 wrong passwords lock one account; an office sharing one IP gets more room before the IP itself is locked.
const MAX_FAILURES = (key: string) => (key.startsWith("ip:") ? 30 : 5);
const failures = new Map<string, number[]>();

function recent(key: string, now: number) {
  const list = (failures.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length) failures.set(key, list);
  else failures.delete(key);
  return list;
}

/** Minutes until the key may try again, or 0 if allowed. */
export function lockedMinutes(keys: string[]): number {
  const now = Date.now();
  let wait = 0;
  for (const k of keys) {
    const list = recent(k, now);
    if (list.length >= MAX_FAILURES(k)) wait = Math.max(wait, Math.ceil((list[0] + WINDOW_MS - now) / 60000));
  }
  return wait;
}

export function recordFailure(keys: string[]) {
  const now = Date.now();
  for (const k of keys) failures.set(k, [...recent(k, now), now]);
  if (failures.size > 10000) failures.clear(); // memory guard
}

export function clearFailures(keys: string[]) {
  for (const k of keys) failures.delete(k);
}
