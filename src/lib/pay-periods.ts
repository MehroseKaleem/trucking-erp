import "server-only";
import { db } from "./db";

export async function getCompanyPaySchedule() {
  const c = await db.company.findFirst({ select: { driverPayLagDays: true, dispatcherPayLagDays: true } });
  return { driverLag: c?.driverPayLagDays ?? 10, dispatcherLag: c?.dispatcherPayLagDays ?? 3 };
}
