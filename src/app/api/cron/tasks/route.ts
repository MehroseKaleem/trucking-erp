import { NextResponse } from "next/server";
import { syncTasks } from "@/lib/tasks";
import { recordMonthlyExpenses } from "@/lib/recurring";

/**
 * Daily job (Vercel Cron, see vercel.json): expiration tasks + reminders, and this month's
 * insurance premiums and repeating expenses. Protected by CRON_SECRET.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new NextResponse("Not allowed", { status: 401 });
  await syncTasks({ sendReminders: true, force: true });
  const recorded = await recordMonthlyExpenses(null);
  return NextResponse.json({ ok: true, recorded });
}
