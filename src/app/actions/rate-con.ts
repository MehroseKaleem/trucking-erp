"use server";

import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission, getCurrentUser, AuthError } from "@/lib/auth";
import { FileRejected, readUploadedFile } from "@/lib/file-store";
import { auditOverride, guardDuplicate, type DuplicateHit } from "@/lib/duplicates";
import { guessRateCon, pdfText, type RateConGuess } from "@/lib/pdf-text";
import { type ActionResult, RuleError, fail, revalidateAll } from "@/lib/action-utils";

/**
 * Upload the rate con to a load. "Rate con number wins": when asked, the load takes the rate con's number
 * and its old number is kept (oldLoadNumbers) so old statements still match.
 */
export async function uploadRateCon(form: FormData): Promise<ActionResult> {
  try {
    const user = await getCurrentUser();
    if (!user) throw new AuthError("You are signed out.");
    if (!["OWNER", "DISPATCHER", "ACCOUNTANT"].includes(user.role)) throw new AuthError("Your role can't upload rate cons.");
    const loadId = String(form.get("loadId") ?? "");
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new RuleError("Choose the rate con file.");
    const up = await readUploadedFile(file);
    const hash = createHash("sha256").update(up.data).digest("hex");
    const number = String(form.get("rateConNumber") ?? "").trim() || null;
    const useNumber = form.get("useNumber") === "1";
    const load = await db.load.findUniqueOrThrow({ where: { id: loadId }, select: { id: true, loadNumber: true, oldLoadNumbers: true, rateConNumber: true } });

    // Same rate con file again, or the same rate con number on another load.
    let hit: DuplicateHit | null = null;
    const sameFile = await db.document.findFirst({ where: { contentHash: hash }, select: { id: true, name: true, entityId: true } });
    if (sameFile) hit = { message: `This rate con file is already uploaded (“${sameFile.name}”).`, href: sameFile.entityId ? `/loads?open=${sameFile.entityId}` : `/documents?open=${sameFile.id}`, entityType: "Document", entityId: sameFile.id };
    if (!hit && number) {
      const other = await db.load.findFirst({ where: { id: { not: loadId }, OR: [{ rateConNumber: { equals: number, mode: "insensitive" } }, { loadNumber: { equals: number, mode: "insensitive" } }, { oldLoadNumbers: { has: number } }] }, select: { id: true, loadNumber: true } });
      if (other) hit = { message: `Rate con number ${number} is already on ${other.loadNumber}.`, href: `/loads?open=${other.id}`, entityType: "Load", entityId: other.id };
    }
    const reason = guardDuplicate(hit, String(form.get("duplicateReason") ?? "") || null);

    await db.$transaction(async (tx) => {
      const doc = await tx.document.create({
        data: {
          entityType: "Load", entityId: loadId, category: "Rate Confirmation", name: `Rate con ${number ?? load.loadNumber}`, docNumber: number,
          fileData: new Uint8Array(up.data), fileName: up.fileName, fileSize: up.fileSize, mimeType: up.mimeType, contentHash: hash, uploadedById: user.id,
        },
      });
      if (useNumber && number && number !== load.loadNumber) {
        const taken = await tx.load.findFirst({ where: { loadNumber: number, id: { not: loadId } } });
        if (taken) throw new RuleError(`Load number ${number} is already used by another load.`);
        await tx.load.update({ where: { id: loadId }, data: { loadNumber: number, rateConNumber: number, oldLoadNumbers: [...new Set([...load.oldLoadNumbers, load.loadNumber])] } });
        await audit(tx, { userId: user.id, action: "LOAD_UPDATED", entityType: "Load", entityId: loadId, summary: `${load.loadNumber} renamed to rate con number ${number} (old number kept)` });
      } else if (number && !load.rateConNumber) {
        await tx.load.update({ where: { id: loadId }, data: { rateConNumber: number } });
      }
      await audit(tx, { userId: user.id, action: "DOCUMENT_CREATED", entityType: "Document", entityId: doc.id, summary: `Rate con uploaded to ${load.loadNumber}` });
      await auditOverride(tx, user, reason, { entityType: "Document", entityId: doc.id, label: "rate con" }, hit);
    });
    revalidateAll();
    return { ok: true, message: "Rate con uploaded." };
  } catch (e) {
    if (e instanceof FileRejected) return { ok: false, error: e.message };
    return fail(e);
  }
}

/** Read the load number, broker, cities, dates and pay from a rate con PDF to fill the form. */
export async function readRateCon(form: FormData): Promise<ActionResult<RateConGuess>> {
  try {
    await assertPermission("loads:edit");
    const file = form.get("file");
    if (!(file instanceof File)) throw new RuleError("Choose a file.");
    const up = await readUploadedFile(file);
    if (up.mimeType !== "application/pdf") throw new RuleError("Only PDF rate cons can be read. Photos must be typed in.");
    const text = await pdfText(up.data);
    if (text.trim().length < 20) throw new RuleError("This PDF has no readable text (it may be a scan). Please type the fields in.");
    return { ok: true, data: guessRateCon(text) };
  } catch (e) {
    if (e instanceof FileRejected) return { ok: false, error: e.message };
    return fail(e);
  }
}
