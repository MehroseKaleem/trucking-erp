"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { fmtDay, todayInCompanyTz } from "@/lib/dates";
import { FileRejected, readUploadedFile } from "@/lib/file-store";
import { pdfText } from "@/lib/pdf-text";
import { type ActionResult, RuleError, fail, invalid, reqText, revalidateAll } from "@/lib/action-utils";

const tplSchema = z.object({ name: reqText("Template name"), body: z.string().trim().min(10, "Write the letter").max(20000) });

export async function saveTemplate(id: string | null, input: z.input<typeof tplSchema>): Promise<ActionResult> {
  try {
    const user = await assertPermission("letters:manage");
    const parsed = tplSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const t = id ? await db.letterTemplate.update({ where: { id }, data: parsed.data }) : await db.letterTemplate.create({ data: parsed.data });
    await audit(db, { userId: user.id, action: "TEMPLATE_SAVED", entityType: "LetterTemplate", entityId: t.id, summary: `Letter template “${t.name}” saved` });
    revalidateAll();
    return { ok: true, message: "Template saved." };
  } catch (e) {
    return fail(e);
  }
}

/** Make a new template from an uploaded letter (PDF text is read; the office edits it into a template). */
export async function templateFromUpload(form: FormData): Promise<ActionResult<{ body: string }>> {
  try {
    await assertPermission("letters:manage");
    const f = form.get("file");
    if (!(f instanceof File)) throw new RuleError("Choose a PDF letter.");
    const up = await readUploadedFile(f);
    if (up.mimeType !== "application/pdf") throw new RuleError("Only PDF letters can be read. For a photo, type the template.");
    const text = (await pdfText(up.data)).trim();
    if (text.length < 20) throw new RuleError("No text could be read from this PDF.");
    return { ok: true, data: { body: text } };
  } catch (e) {
    if (e instanceof FileRejected) return { ok: false, error: e.message };
    return fail(e);
  }
}

/** Fill [Field] placeholders from a team member's record. */
export async function fillLetter(templateId: string, person: { type: "DRIVER" | "DISPATCHER" | "TEAM"; id: string }, effectiveDate: string): Promise<ActionResult<{ body: string; name: string }>> {
  try {
    await assertPermission("letters:manage");
    const t = await db.letterTemplate.findUniqueOrThrow({ where: { id: templateId } });
    const company = await db.company.findFirst();
    const p = person.type === "DRIVER" ? await db.driver.findUniqueOrThrow({ where: { id: person.id } }) : person.type === "DISPATCHER" ? await db.dispatcher.findUniqueOrThrow({ where: { id: person.id } }) : await db.teamMember.findUniqueOrThrow({ where: { id: person.id } });
    const start = "hireDate" in p ? p.hireDate : "startDate" in p ? p.startDate : null;
    const values: Record<string, string> = {
      "Full name": p.name, "First name": p.name.split(" ")[0], "Address": p.address ?? "", "Phone": p.phone ?? "", "Email": p.email ?? "",
      "Position": person.type === "DRIVER" ? "Driver (1099 contractor)" : person.type === "DISPATCHER" ? "Dispatcher (1099 contractor)" : "Contractor",
      "Start date": start ? fmtDay(start) : "", "End date": p.endDate ? fmtDay(p.endDate) : "",
      "Effective date": effectiveDate ? fmtDay(new Date(`${effectiveDate}T00:00:00Z`)) : "", "Today": fmtDay(new Date(`${todayInCompanyTz()}T00:00:00Z`)),
      "Company name": company?.name ?? "", "Company address": company?.address ?? "", "Company phone": company?.phone ?? "",
    };
    const body = t.body.replace(/\[([^\]]+)\]/g, (m, k: string) => values[k.trim()] ?? m);
    return { ok: true, data: { body, name: p.name } };
  } catch (e) {
    return fail(e);
  }
}

const letterSchema = z.object({
  templateId: z.string().optional(), personType: z.enum(["DRIVER", "DISPATCHER", "TEAM"]).optional(), personId: z.string().optional(), personName: z.string().optional(),
  title: reqText("Title"), body: z.string().trim().min(10, "The letter is empty").max(20000),
});

/** Save the letter — the copy on file. It can be printed or saved as PDF from its page. */
export async function saveLetter(id: string | null, input: z.input<typeof letterSchema>): Promise<ActionResult<{ id: string }>> {
  try {
    const user = await assertPermission("letters:manage");
    const parsed = letterSchema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const data = { templateId: v.templateId || null, personType: v.personType || null, personId: v.personId || null, personName: v.personName || null, title: v.title, body: v.body, createdById: user.id };
    const l = id ? await db.letter.update({ where: { id }, data }) : await db.letter.create({ data });
    await audit(db, { userId: user.id, action: "LETTER_SAVED", entityType: "Letter", entityId: l.id, summary: `Letter “${v.title}”${v.personName ? ` for ${v.personName}` : ""} saved` });
    revalidateAll();
    return { ok: true, data: { id: l.id }, message: "Letter saved (copy on file)." };
  } catch (e) {
    return fail(e);
  }
}
