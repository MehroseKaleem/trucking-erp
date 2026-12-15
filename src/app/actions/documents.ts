"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { fromDateInput } from "@/lib/dates";
import { DOC_CATEGORIES, DOC_ENTITY_TYPES } from "@/lib/catalog";
import { FileRejected, readUploadedFile } from "@/lib/file-store";
import { type ActionResult, fail, invalid, optDateStr, optText, reqText, revalidateAll } from "@/lib/action-utils";

const schema = z
  .object({
    name: reqText("Document name"),
    category: z.enum(DOC_CATEGORIES),
    entityType: z.enum(DOC_ENTITY_TYPES),
    entityId: optText,
    expiresAt: optDateStr,
    notes: optText,
  })
  .refine((v) => v.entityType === "Company" || v.entityId, { path: ["entityId"], message: "Choose which one" });

/** Create or update a compliance document. Accepts FormData so a file can be attached (optional). */
export async function saveDocument(id: string | null, form: FormData): Promise<ActionResult> {
  try {
    const user = await assertPermission("documents:edit");
    const parsed = schema.safeParse({
      name: form.get("name"),
      category: form.get("category"),
      entityType: form.get("entityType"),
      entityId: form.get("entityId") || undefined,
      expiresAt: form.get("expiresAt") || undefined,
      notes: form.get("notes") || undefined,
    });
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;

    const file = form.get("file");
    const upload = file instanceof File && file.size > 0 ? await readUploadedFile(file) : null;

    const data = {
      name: v.name, category: v.category, entityType: v.entityType, entityId: v.entityType === "Company" ? null : v.entityId,
      expiresAt: v.expiresAt ? fromDateInput(v.expiresAt) : null, notes: v.notes,
      ...(upload && { fileData: new Uint8Array(upload.data), fileUrl: null, fileName: upload.fileName, fileSize: upload.fileSize, mimeType: upload.mimeType, uploadedById: user.id }),
    };

    await db.$transaction(async (tx) => {
      const r = id ? await tx.document.update({ where: { id }, data, select: { id: true } }) : await tx.document.create({ data, select: { id: true } });
      await audit(tx, {
        userId: user.id, action: id ? "DOCUMENT_UPDATED" : "DOCUMENT_CREATED", entityType: "Document", entityId: r.id,
        summary: `${v.name} ${id ? "updated" : "added"}${upload ? ` (file: ${upload.fileName})` : ""}`,
      });
    });
    revalidateAll();
    return { ok: true, message: id ? "Document updated." : "Document added." };
  } catch (e) {
    if (e instanceof FileRejected) return { ok: false, error: e.message, fieldErrors: { file: e.message } };
    return fail(e);
  }
}

export async function deleteDocument(id: string): Promise<ActionResult> {
  try {
    const user = await assertPermission("documents:edit");
    await db.$transaction(async (tx) => {
      const r = await tx.document.delete({ where: { id }, select: { name: true } });
      await audit(tx, { userId: user.id, action: "DOCUMENT_DELETED", entityType: "Document", entityId: id, summary: `${r.name} deleted` });
    });
    revalidateAll();
    return { ok: true, message: "Document deleted." };
  } catch (e) {
    return fail(e);
  }
}
