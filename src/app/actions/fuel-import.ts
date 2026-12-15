"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { fromDateInput } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { pdfText } from "@/lib/pdf-text";
import { FileRejected } from "@/lib/file-store";
import { parseFuelCsv, parseFuelPdfText, statementFingerprint, type ImportRow } from "@/lib/fuel-import";
import { findDuplicateFuel, refreshMpg, syncFuelExpense } from "@/lib/fuel";
import { type ActionResult, RuleError, fail, revalidateAll } from "@/lib/action-utils";

export type PreviewRow = ImportRow & { truckId: string | null; trailerId: string | null; duplicate: boolean };

/** Read a fuel card file and show what would be saved. Already-saved purchases are marked and will be skipped. */
export async function previewFuelFile(form: FormData): Promise<ActionResult<{ rows: PreviewRow[]; problems: string[]; fileName: string; alreadyImported: string | null }>> {
  try {
    await assertPermission("fuel:edit");
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new RuleError("Choose the fuel card file.");
    if (file.size > 8 * 1024 * 1024) throw new FileRejected("Files must be 8 MB or smaller.");
    const buf = Buffer.from(await file.arrayBuffer());
    const isPdf = buf.subarray(0, 5).toString("latin1") === "%PDF-";
    const parsed = isPdf ? parseFuelPdfText(await pdfText(buf)) : parseFuelCsv(buf.toString("utf8"));
    const [trucks, trailers] = await Promise.all([db.truck.findMany({ select: { id: true, unitNumber: true } }), db.trailer.findMany({ select: { id: true, unitNumber: true } })]);
    const norm = (s: string) => s.replace(/^#|unit\s*/i, "").trim().toLowerCase();
    const rows: PreviewRow[] = [];
    for (const r of parsed.rows) {
      const truck = r.unit ? trucks.find((t) => norm(t.unitNumber) === norm(r.unit!)) : null;
      const trailer = r.unit ? trailers.find((t) => norm(t.unitNumber) === norm(r.unit!)) : null;
      const kind = trailer && !truck ? "REEFER" : r.kind;
      const truckId = kind === "REEFER" ? null : truck?.id ?? null;
      const trailerId = kind === "REEFER" ? trailer?.id ?? null : null;
      const dup = truckId || trailerId ? await findDuplicateFuel(db, { date: fromDateInput(r.date), truckId, trailerId, totalCents: r.totalCents, cardLast4: r.cardLast4, kind }, null) : null;
      rows.push({ ...r, kind, truckId, trailerId, duplicate: !!dup });
    }
    const fp = statementFingerprint(parsed.rows);
    const before = await db.fuelImport.findUnique({ where: { fingerprint: fp } });
    return {
      ok: true,
      data: { rows, problems: parsed.problems, fileName: file.name, alreadyImported: before ? `This statement was already imported on ${before.createdAt.toLocaleDateString("en-US")} (${before.fileName}).` : null },
    };
  } catch (e) {
    if (e instanceof FileRejected) return { ok: false, error: e.message };
    return fail(e);
  }
}

const rowSchema = z.object({
  date: z.string(), unit: z.string().nullable(), cardLast4: z.string().nullable(), location: z.string().min(1), state: z.string().nullable(), product: z.string(),
  kind: z.enum(["FUEL", "NON_FUEL", "REEFER"]), gallons: z.number().nullable(), pricePerGallon: z.number().nullable(), totalCents: z.number().int(), odometer: z.number().nullable(),
  truckId: z.string().nullable(), trailerId: z.string().nullable(), duplicate: z.boolean(),
});

/** Save the previewed purchases. Exact repeats are skipped and counted, never saved twice. The file is kept as a paper to check against later. */
export async function importFuelRows(form: FormData): Promise<ActionResult> {
  try {
    const user = await assertPermission("fuel:edit");
    const input = { fileName: String(form.get("fileName") ?? "fuel file"), source: String(form.get("source") ?? "Other") };
    const rows = z.array(rowSchema).parse(JSON.parse(String(form.get("rows") ?? "[]")));
    const file = form.get("file");
    if (!rows.length) throw new RuleError("Nothing to import.");
    const fp = statementFingerprint(rows);
    if (await db.fuelImport.findUnique({ where: { fingerprint: fp } })) {
      return { ok: true, message: `0 purchases saved — this statement was already imported (PDF and CSV of the same statement count once). ${rows.length} skipped.` };
    }
    const unassigned = rows.filter((r) => !r.truckId && !r.trailerId);
    if (unassigned.length) throw new RuleError(`${unassigned.length} line${unassigned.length > 1 ? "s have" : " has"} no truck or trailer. Pick one for each line first.`);
    let saved = 0;
    let skipped = 0;
    const touched = new Set<string>();
    let documentId: string | null = null;
    if (file instanceof File && file.size > 0 && file.size <= 4 * 1024 * 1024) {
      const buf = Buffer.from(await file.arrayBuffer());
      const isPdf = buf.subarray(0, 5).toString("latin1") === "%PDF-";
      const doc = await db.document.create({
        data: {
          entityType: "Company", category: "Fuel Statement", name: `${input.source} statement — ${input.fileName}`.slice(0, 150), fileData: new Uint8Array(buf),
          fileName: input.fileName.slice(0, 120), fileSize: buf.length, mimeType: isPdf ? "application/pdf" : "text/csv", uploadedById: user.id,
          contentHash: (await import("node:crypto")).createHash("sha256").update(buf).digest("hex"),
        },
        select: { id: true },
      });
      documentId = doc.id;
    }
    const imp = await db.fuelImport.create({
      data: {
        fileName: input.fileName.slice(0, 120), source: input.source.slice(0, 40) || "Other", fingerprint: fp, totalCents: rows.reduce((s, r) => s + r.totalCents, 0), rowCount: rows.length,
        savedCount: 0, skippedCount: 0, createdById: user.id, documentId,
        periodStart: fromDateInput(rows.map((r) => r.date).sort()[0]), periodEnd: fromDateInput(rows.map((r) => r.date).sort().at(-1)!),
      },
    });
    for (const r of rows) {
      const date = fromDateInput(r.date);
      await db.$transaction(async (tx) => {
        const dup = await findDuplicateFuel(tx, { date, truckId: r.truckId, trailerId: r.trailerId, totalCents: r.totalCents, cardLast4: r.cardLast4, kind: r.kind }, null);
        if (dup) { skipped++; return; }
        const row = await tx.fuelPurchase.create({
          data: {
            date, kind: r.kind, truckId: r.truckId, trailerId: r.trailerId, location: r.location, state: r.state, description: r.kind === "NON_FUEL" ? r.product : null,
            gallonsTenths: r.gallons != null ? Math.round(r.gallons * 10) : null, pricePerGalMils: r.pricePerGallon != null ? Math.round(r.pricePerGallon * 1000) : null,
            totalCents: r.totalCents, odometer: r.kind === "FUEL" ? r.odometer : null, paymentCard: input.source, cardLast4: r.cardLast4, importId: imp.id,
          },
        });
        await syncFuelExpense(tx, row);
        if (r.truckId && r.kind === "FUEL") touched.add(r.truckId);
        saved++;
      });
    }
    for (const t of touched) await db.$transaction((tx) => refreshMpg(tx, t));
    await db.fuelImport.update({ where: { id: imp.id }, data: { savedCount: saved, skippedCount: skipped } });
    await audit(db, { userId: user.id, action: "FUEL_IMPORTED", entityType: "FuelImport", entityId: imp.id, summary: `Fuel file ${input.fileName}: ${saved} saved, ${skipped} already saved were skipped (${formatMoney(imp.totalCents)})` });
    revalidateAll();
    return { ok: true, message: `${saved} purchase${saved === 1 ? "" : "s"} saved, ${skipped} already saved ${skipped === 1 ? "was" : "were"} skipped.` };
  } catch (e) {
    return fail(e);
  }
}
