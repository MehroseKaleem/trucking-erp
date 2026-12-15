import { NextResponse } from "next/server";
import { syncTasks } from "@/lib/tasks";
import { recordMonthlyExpenses } from "@/lib/recurring";
import { rawDb, runAsCompany } from "@/lib/db";

/**
 * Daily job (Vercel Cron, see vercel.json): expiration tasks + reminders, and this month's
 * insurance premiums and repeating expenses. Protected by CRON_SECRET.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new NextResponse("Not allowed", { status: 401 });
  // Each company's tasks, reminders and monthly expenses are handled on their own.
  let recorded = 0;
  for (const c of await rawDb.company.findMany({ select: { id: true } })) {
    await runAsCompany(c.id, async () => {
      await syncTasks({ sendReminders: true, force: true });
      recorded += await recordMonthlyExpenses(null);
    });
  }
  return NextResponse.json({ ok: true, recorded });
}
