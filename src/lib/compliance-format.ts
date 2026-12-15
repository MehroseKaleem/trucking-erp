// Display helpers for compliance due dates (safe for client components).

export function complianceTone(days: number | null): "bad" | "warn" | "ok" {
  if (days === null || days < 0) return "bad";
  if (days <= 30) return "warn";
  return "ok";
}

export function complianceLabel(days: number | null): string {
  if (days === null) return "Action needed";
  if (days < 0) return `Overdue ${-days}d`;
  if (days === 0) return "Due today";
  return `Due in ${days}d`;
}
