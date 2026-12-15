import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { exportAllData } from "@/lib/backup";
import { todayInCompanyTz } from "@/lib/dates";

/** Owner-only: download a full JSON backup of the database. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "settings:manage") || user.impersonatorId) return new NextResponse("Not allowed", { status: 403 });
  const data = await exportAllData();
  await audit(db, { userId: user.id, action: "BACKUP_EXPORTED", entityType: "System", entityId: "backup", summary: `${user.name} downloaded a data backup` });
  return new NextResponse(JSON.stringify(data), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="trucking-erp-backup-${todayInCompanyTz()}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
