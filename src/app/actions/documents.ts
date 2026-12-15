"use server";

import { createHash } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthError, getCurrentUser, type CurrentUser } from "@/lib/auth";
import { fmtDay, fromDateInput } from "@/lib/dates";
import { DOC_ENTITY_TYPES, ENTITY_LABEL } from "@/lib/catalog";
import { FileRejected, readUploadedFile } from "@/lib/file-store";
import { allowedCodes } from "@/lib/lists";
import { canEditDoc } from "@/lib/doc-access";
import { driverScope } from "@/lib/doc-scope";
import { syncRecordDate } from "@/lib/papers";
import { auditOverride, guardDuplicate, type DuplicateHit } from "@/lib/duplicates";
import { type ActionResult, RuleError, fail, invalid, optDateStr, optText, reqText, revalidateAll } from "@/lib/action-utils";

const schema = z
  .object({
    name: reqText("Document name"),
    category: z.string().trim().min(1, "Choose a category"),
    entityType: z.enum(DOC_ENTITY_TYPES),
    entityId: optText,
    expiresAt: optDateStr,
    docNumber: optText,
    notes: optText,
    duplicateReason: z.string().trim().max(300).optional(),
  })
  .refine((v) => v.entityType === "Company" || v.entityId, { path: ["entityId"], message: "Choose which one" });

async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("You are signed out. Please sign in again.");
  return user;
}

/** Same paper already saved? Same file, or same category + same record + same expiration date, or same rate con number. */
async function findDuplicateDoc(v: { category: string; entityType: string; entityId: string | null; expiresAt: Date | null; docNumber: string | null }, hash: string | null, excludeId: string | null): Promise<DuplicateHit | null> {
  const not = excludeId ? { id: { not: excludeId } } : {};
  if (hash) {
    const same = await db.document.findFirst({ where: { ...not, contentHash: hash }, select: { id: true, name: true, entityType: true } });
    if (same) return { message: `This exact file is already saved as “${same.name}” (${ENTITY_LABEL[same.entityType] ?? same.entityType}).`, href: `/documents?open=${same.id}`, entityType: "Document", entityId: same.id };
  }
  if (v.category === "Rate Confirmation" && v.docNumber) {
    const rc = await db.document.findFirst({ where: { ...not, category: "Rate Confirmation", docNumber: { equals: v.docNumber, mode: "insensitive" } }, select: { id: true, name: true } });
    if (rc) return { message: `Rate con number ${v.docNumber} is already uploaded (“${rc.name}”).`, href: `/documents?open=${rc.id}`, entityType: "Document", entityId: rc.id };
  }
  if (v.expiresAt) {
    const d = await db.document.findFirst({ where: { ...not, category: v.category, entityType: v.entityType, entityId: v.entityId, expiresAt: v.expiresAt }, select: { id: true, name: true } });
    if (d) return { message: `“${d.name}” is already saved for this ${ENTITY_LABEL[v.entityType]?.toLowerCase() ?? "record"} with the same expiration date (${fmtDay(v.expiresAt)}).`, href: `/documents?open=${d.id}`, entityType: "Document", entityId: d.id };
  }
  return null;
}

/** Create or update a paper. Accepts FormData so a file can be attached. Uploading a newer paper updates the record's date and closes its task. */
export async function saveDocument(id: string | null, form: FormData): Promise<ActionResult<{ id: string }>> {
  try {
    const user = await requireUser();
    const parsed = schema.safeParse({
      name: form.get("name"),
      category: form.get("category"),
      entityType: form.get("entityType"),
      entityId: form.get("entityId") || undefined,
      expiresAt: form.get("expiresAt") || undefined,
      docNumber: form.get("docNumber") || undefined,
      notes: form.get("notes") || undefined,
      duplicateReason: form.get("duplicateReason") || undefined,
    });
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const existing = id ? await db.document.findUnique({ where: { id }, select: { category: true, entityType: true, entityId: true } }) : null;
    if (!(await allowedCodes("DOC_CATEGORY", existing?.category)).has(v.category)) return { ok: false, error: "Choose a category from the list.", fieldErrors: { category: "Choose from the list" } };
    const scope = user.role === "DRIVER" ? await driverScope(user.driverId) : undefined;
    const ref = { entityType: v.entityType, entityId: v.entityType === "Company" ? null : v.entityId, category: v.category };
    if (!canEditDoc(user, ref, scope) || (existing && !canEditDoc(user, existing, scope))) throw new AuthError("Your role can't upload or change this paper.");

    const file = form.get("file");
    const upload = file instanceof File && file.size > 0 ? await readUploadedFile(file) : null;
    const hash = upload ? createHash("sha256").update(upload.data).digest("hex") : null;
    const expiresAt = v.expiresAt ? fromDateInput(v.expiresAt) : null;

    const hit = await findDuplicateDoc({ ...ref, expiresAt, docNumber: v.docNumber }, hash, id);
    const reason = guardDuplicate(hit, v.duplicateReason);

    const data = {
      name: v.name, category: v.category, entityType: v.entityType, entityId: ref.entityId, expiresAt, notes: v.notes, docNumber: v.docNumber,
      ...(upload && { fileData: new Uint8Array(upload.data), fileUrl: null, fileName: upload.fileName, fileSize: upload.fileSize, mimeType: upload.mimeType, uploadedById: user.id, contentHash: hash }),
    };

    const saved = await db.$transaction(async (tx) => {
      const r = id ? await tx.document.update({ where: { id }, data, select: { id: true } }) : await tx.document.create({ data, select: { id: true } });
      await syncRecordDate(tx, { ...ref, expiresAt });
      await audit(tx, {
        userId: user.id, action: id ? "DOCUMENT_UPDATED" : "DOCUMENT_CREATED", entityType: "Document", entityId: r.id,
        summary: `${v.name} ${id ? "updated" : "added"}${upload ? ` (file: ${upload.fileName})` : ""}`,
      });
      await auditOverride(tx, user, reason, { entityType: "Document", entityId: r.id, label: v.name }, hit);
      return r;
    });
    // A new paper with a new date closes its expiration task and plans the next one.
    const { syncTasks } = await import("@/lib/tasks");
    await syncTasks({ sendReminders: false }).catch((e) => console.error("task sync", e));
    revalidateAll();
    return { ok: true, data: { id: saved.id }, message: id ? "Paper updated." : "Paper added." };
  } catch (e) {
    if (e instanceof FileRejected) return { ok: false, error: e.message, fieldErrors: { file: e.message } };
    return fail(e);
  }
}

export async function deleteDocument(id: string): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const doc = await db.document.findUnique({ where: { id }, select: { name: true, entityType: true, entityId: true, category: true } });
    if (!doc) throw new RuleError("Paper not found.");
    const scope = user.role === "DRIVER" ? await driverScope(user.driverId) : undefined;
    if (!canEditDoc(user, doc, scope) || user.role === "DRIVER") throw new AuthError("Your role can't remove this paper.");
    await db.$transaction(async (tx) => {
      await tx.document.delete({ where: { id } });
      await audit(tx, { userId: user.id, action: "DOCUMENT_DELETED", entityType: "Document", entityId: id, summary: `${doc.name} deleted` });
    });
    revalidateAll();
    return { ok: true, message: "Paper deleted." };
  } catch (e) {
    return fail(e);
  }
}
