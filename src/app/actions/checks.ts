"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { dollarsToCents, formatMoney } from "@/lib/money";
import { fromDateInput } from "@/lib/dates";
import { syncFuelExpense } from "@/lib/fuel";
import { type ActionResult, RuleError, fail, revalidateAll } from "@/lib/action-utils";

/** Accept a difference with a note (or mark it fixed). Nothing in the records changes. */
export async function resolveCheck(key: string, status: "ACCEPTED" | "FIXED", note: string): Promise<ActionResult> {
  try {
    const user = await assertPermission("checks:view");
    if (status === "ACCEPTED" && note.trim().length < 3) throw new RuleError("Write a short note explaining why it is OK.");
    await db.checkResolution.upsert({ where: { key }, create: { key, status, note: note.trim() || null, userId: user.id, userName: user.name }, update: { status, note: note.trim() || null, userId: user.id, userName: user.name } });
    await audit(db, { userId: user.id, action: "CHECK_RESOLVED", entityType: "Check", entityId: key.slice(0, 60), summary: `${status === "ACCEPTED" ? "Accepted" : "Marked fixed"}: ${note || key}` });
    revalidateAll();
    return { ok: true, message: status === "ACCEPTED" ? "Accepted with your note." : "Marked fixed." };
  } catch (e) {
    return fail(e);
  }
}

/** "Use the paper's value": update the system field to what the paper says. Kept in the Audit Log. */
export async function applyPaperValue(recordType: string, recordId: string, field: string, value: string): Promise<ActionResult> {
  try {
    const user = await assertPermission("checks:view");
    let summary = "";
    if (recordType === "Load") {
      const l = await db.load.findUniqueOrThrow({ where: { id: recordId }, include: { payLines: { select: { id: true } } } });
      if (field === "rate") {
        const cents = dollarsToCents(value);
        if (!(cents > 0)) throw new RuleError("Enter the paper's amount.");
        if (l.payLines.length || l.status === "PAID") throw new RuleError(`${l.loadNumber} is already on a pay statement or paid; correct it with an adjustment instead.`);
        await db.load.update({ where: { id: l.id }, data: { rateCents: cents - l.extrasCents, rateConAmountCents: cents } });
        summary = `${l.loadNumber} amount changed from ${formatMoney(l.rateCents + l.extrasCents)} to ${formatMoney(cents)} (paper value)`;
      } else if (field === "rateConNumber" || field === "brokerLoadNumber") {
        await db.load.update({ where: { id: l.id }, data: { [field]: value.trim() || null } });
        summary = `${l.loadNumber} ${field === "rateConNumber" ? "rate con #" : "broker reference #"} set to ${value} (paper value)`;
      } else if (field === "weightLbs") {
        const n = Number(value.replace(/,/g, ""));
        if (!(n > 0 && n <= 80000)) throw new RuleError("Enter the weight.");
        await db.load.update({ where: { id: l.id }, data: { weightLbs: Math.round(n) } });
        summary = `${l.loadNumber} weight set to ${n} lbs (paper value)`;
      } else throw new RuleError("This field can't be changed from here.");
    } else if (recordType === "FuelPurchase") {
      const cents = dollarsToCents(value);
      if (!(cents > 0)) throw new RuleError("Enter the paper's amount.");
      await db.$transaction(async (tx) => {
        const f = await tx.fuelPurchase.findUniqueOrThrow({ where: { id: recordId } });
        const ppg = f.gallonsTenths ? Math.round((cents * 100) / f.gallonsTenths) : f.pricePerGalMils;
        const row = await tx.fuelPurchase.update({ where: { id: f.id }, data: { totalCents: cents, pricePerGalMils: ppg } });
        await syncFuelExpense(tx, row);
        summary = `Fuel at ${f.location} (${f.date.toISOString().slice(0, 10)}) changed from ${formatMoney(f.totalCents)} to ${formatMoney(cents)} (paper value); its expense too`;
      });
    } else throw new RuleError("This record can't be changed from here.");
    await audit(db, { userId: user.id, action: "PAPER_VALUE_USED", entityType: recordType, entityId: recordId, summary });
    revalidateAll();
    return { ok: true, message: "Updated to the paper's value." };
  } catch (e) {
    return fail(e);
  }
}

const markSchema = z.object({
  recordType: z.string(), recordId: z.string(), documentId: z.string().nullish(),
  fields: z.array(z.object({ field: z.string(), paper: z.string().optional(), system: z.string().optional(), decision: z.enum(["MATCH", "USED_PAPER", "KEPT_SYSTEM"]), note: z.string().optional() })),
});

/** Mark as checked (everything green or explained), with the person's name and the date. Notes for "Keep the system value" go to the Audit Log. */
export async function markPaperChecked(input: z.input<typeof markSchema>): Promise<ActionResult> {
  try {
    const user = await assertPermission("checks:view");
    const v = markSchema.parse(input);
    const unexplained = v.fields.filter((f) => f.decision === "KEPT_SYSTEM" && (f.note ?? "").trim().length < 3);
    if (unexplained.length) throw new RuleError(`Write a short note for: ${unexplained.map((f) => f.field).join(", ")}.`);
    const where = { recordType_recordId_documentId: { recordType: v.recordType, recordId: v.recordId, documentId: v.documentId ?? "" } };
    const data = { fields: v.fields, status: "CHECKED", checkedById: user.id, checkedByName: user.name, checkedAt: new Date() };
    await db.paperCheck.upsert({ where, create: { recordType: v.recordType, recordId: v.recordId, documentId: v.documentId ?? "", ...data }, update: data });
    for (const f of v.fields.filter((x) => x.decision === "KEPT_SYSTEM")) {
      await audit(db, { userId: user.id, action: "PAPER_CHECKED", entityType: v.recordType, entityId: v.recordId, summary: `Kept the system value for ${f.field} (paper ${f.paper ?? "—"} | system ${f.system ?? "—"}): ${f.note}` });
    }
    await audit(db, { userId: user.id, action: "PAPER_CHECKED", entityType: v.recordType, entityId: v.recordId, summary: `Checked against the paper by ${user.name}` });
    revalidateAll();
    return { ok: true, message: "Marked as checked." };
  } catch (e) {
    return fail(e);
  }
}

/** A purchase on the fuel statement that is missing from the system: "Add it". */
export async function addFuelFromPaper(input: { date: string; totalCents: number; location: string; cardLast4: string | null; gallons: number | null; ppg: number | null; truckId: string }): Promise<ActionResult> {
  try {
    const user = await assertPermission("fuel:edit");
    await db.$transaction(async (tx) => {
      const row = await tx.fuelPurchase.create({
        data: {
          date: fromDateInput(input.date), kind: input.gallons ? "FUEL" : "NON_FUEL", truckId: input.truckId, location: input.location || "Fuel card purchase", cardLast4: input.cardLast4,
          gallonsTenths: input.gallons ? Math.round(input.gallons * 10) : null, pricePerGalMils: input.ppg ? Math.round(input.ppg * 1000) : null, totalCents: input.totalCents, paymentCard: "Fuel card",
        },
      });
      await syncFuelExpense(tx, row);
      await audit(tx, { userId: user.id, action: "FUEL_CREATED", entityType: "FuelPurchase", entityId: row.id, summary: `Added from the fuel statement: ${formatMoney(input.totalCents)} at ${input.location}` });
    });
    revalidateAll();
    return { ok: true, message: "Purchase added (with its expense)." };
  } catch (e) {
    return fail(e);
  }
}
