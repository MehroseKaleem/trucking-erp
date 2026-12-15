import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { TimeOffView } from "./time-off-view";

export const metadata = { title: "Time Off · Trucking ERP" };

export default async function TimeOffPage() {
  const user = await requireUser("tasks:view");
  const decide = can(user.role, "timeoff:decide");
  const rows = await db.timeOffRequest.findMany({ where: decide ? {} : { requestedById: user.id }, orderBy: [{ status: "asc" }, { startDate: "asc" }] });
  return <TimeOffView rows={rows} canDecide={decide} />;
}
