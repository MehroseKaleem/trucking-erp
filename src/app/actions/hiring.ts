"use server";

import { randomBytes } from "node:crypto";
import { z } from "zod";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { db, rawDb, runAsCompany } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertPermission } from "@/lib/auth";
import { fromDateInput } from "@/lib/dates";
import { FileRejected, readUploadedFile } from "@/lib/file-store";
import { type ActionResult, RuleError, fail, invalid, revalidateAll } from "@/lib/action-utils";

/** A link the company sends to an applicant (no sign-in needed). */
export async function createApplicationLink(note: string): Promise<ActionResult<{ token: string }>> {
  try {
    const user = await assertPermission("hiring:manage");
    const token = randomBytes(12).toString("base64url");
    await db.applicationLink.create({ data: { token, note: note.trim() || null, expiresAt: new Date(Date.now() + 60 * 86400000) } });
    await audit(db, { userId: user.id, action: "APPLICATION_UPDATED", entityType: "ApplicationLink", entityId: token, summary: `Application link made${note ? ` (${note})` : ""}` });
    revalidateAll();
    return { ok: true, data: { token }, message: "Link made. Copy it and send it to the applicant." };
  } catch (e) {
    return fail(e);
  }
}

const appSchema = z.object({
  token: z.string().min(8),
  name: z.string().trim().min(2, "Your full name").max(120),
  email: z.string().trim().optional().refine((v) => !v || z.email().safeParse(v).success, "Invalid email"),
  phone: z.string().trim().min(7, "Your phone number").max(40),
  address: z.string().trim().max(300).optional(),
  cdlNumber: z.string().trim().min(3, "CDL number").max(40),
  cdlState: z.string().trim().length(2, "2-letter state"),
  cdlExpiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "CDL expiration"),
  medicalExpiry: z.string().optional(),
  yearsExperience: z.string().trim().max(10).optional(),
  employers: z.string().trim().max(3000).optional(),
  accidents: z.string().trim().max(3000).optional(),
  signature: z.string().trim().min(2, "Type your full name to sign"),
  consent: z.literal(true, "Please confirm the information is true"),
});

/** Public: an applicant sends the online driver application with their CDL / medical card photos. */
export async function submitApplication(form: FormData): Promise<ActionResult<{ id: string }>> {
  const token = String(form.get("token") ?? "");
  const link = token ? await rawDb.applicationLink.findUnique({ where: { token }, select: { companyId: true } }) : null;
  return runAsCompany(link?.companyId ?? null, () => submitApplicationFor(form));
}

async function submitApplicationFor(form: FormData): Promise<ActionResult<{ id: string }>> {
  try {
    const raw = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
    const parsed = appSchema.safeParse({ ...raw, consent: raw.consent === "on" || raw.consent === "true" });
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    const link = await db.applicationLink.findUnique({ where: { token: v.token } });
    if (!link || !link.active || (link.expiresAt && link.expiresAt < new Date())) throw new RuleError("This application link has expired. Ask the company for a new one.");
    const { token, consent: _c, ...data } = v;
    const app = await db.driverApplication.create({ data: { linkToken: token, name: v.name, email: v.email || null, phone: v.phone, data: { ...data, signedAt: new Date().toISOString() } } });
    for (const [key, cat] of [["cdlFile", "CDL"], ["medicalFile", "Medical Card"], ["otherFile", "Other"]] as const) {
      const f = form.get(key);
      if (f instanceof File && f.size > 0) {
        const up = await readUploadedFile(f);
        await db.document.create({ data: { entityType: "Application", entityId: app.id, category: cat, name: `${v.name} — ${cat}`, fileData: new Uint8Array(up.data), fileName: up.fileName, fileSize: up.fileSize, mimeType: up.mimeType } });
      }
    }
    const managers = await db.user.findMany({ where: { active: true, role: { in: ["OWNER", "FLEET"] } }, select: { id: true } });
    for (const m of managers) await db.notification.create({ data: { userId: m.id, title: `New driver application: ${v.name}`, href: "/hiring" } });
    await audit(db, { userId: null, action: "APPLICATION_RECEIVED", entityType: "DriverApplication", entityId: app.id, summary: `Driver application from ${v.name}` });
    return { ok: true, data: { id: app.id }, message: "Thank you! Your application was sent." };
  } catch (e) {
    if (e instanceof FileRejected) return { ok: false, error: e.message };
    return fail(e);
  }
}

export async function setApplicationStatus(id: string, status: "REVIEWED" | "DECLINED" | "NEW"): Promise<ActionResult> {
  try {
    const user = await assertPermission("hiring:manage");
    const a = await db.driverApplication.update({ where: { id }, data: { status } });
    await audit(db, { userId: user.id, action: "APPLICATION_UPDATED", entityType: "DriverApplication", entityId: id, summary: `${a.name}: ${status.toLowerCase()}` });
    revalidateAll();
    return { ok: true, message: "Updated." };
  } catch (e) {
    return fail(e);
  }
}

/** Onboard a driver from an application: the driver record is made and their uploaded papers move to it. */
export async function onboardFromApplication(id: string): Promise<ActionResult> {
  try {
    const user = await assertPermission("drivers:edit");
    const a = await db.driverApplication.findUniqueOrThrow({ where: { id } });
    if (a.driverId) throw new RuleError("This applicant is already a driver.");
    const d = a.data as Record<string, string>;
    const driver = await db.$transaction(async (tx) => {
      const dr = await tx.driver.create({
        data: {
          name: a.name, phone: a.phone ?? "", email: a.email, taxClass: "C1099", payMethod: "PERCENT_GROSS", payRate: 2500, status: "OFF_DUTY",
          cdlNumber: d.cdlNumber, cdlState: (d.cdlState ?? "TX").toUpperCase(), cdlExpiry: fromDateInput(d.cdlExpiry),
          medicalExpiry: d.medicalExpiry ? fromDateInput(d.medicalExpiry) : fromDateInput(d.cdlExpiry), address: d.address || null, hireDate: new Date(),
        },
      });
      await tx.document.updateMany({ where: { entityType: "Application", entityId: a.id }, data: { entityType: "Driver", entityId: dr.id } });
      await tx.driverApplication.update({ where: { id }, data: { status: "HIRED", driverId: dr.id } });
      await audit(tx, { userId: user.id, action: "DRIVER_CREATED", entityType: "Driver", entityId: dr.id, summary: `${a.name} onboarded from an application` });
      return dr;
    });
    revalidateAll();
    return { ok: true, message: `${driver.name} added to Drivers (Off duty). Set their pay % and truck on the driver record.` };
  } catch (e) {
    return fail(e);
  }
}

const fieldSchema = z.array(z.object({ key: z.string().min(1), label: z.string().min(1), page: z.number().int().min(1), x: z.number().min(0), y: z.number().min(0), size: z.number().min(6).max(24).default(10), type: z.enum(["text", "date", "signature"]) }));

/** Hiring package: upload a PDF form and mark where each field goes (page, x, y in points from the bottom-left). */
export async function saveHiringForm(id: string | null, form: FormData): Promise<ActionResult> {
  try {
    const user = await assertPermission("hiring:manage");
    const name = String(form.get("name") ?? "").trim();
    if (!name) throw new RuleError("Name the form.");
    const fields = fieldSchema.parse(JSON.parse(String(form.get("fields") ?? "[]")));
    const f = form.get("file");
    const up = f instanceof File && f.size > 0 ? await readUploadedFile(f) : null;
    if (up && up.mimeType !== "application/pdf") throw new RuleError("Hiring forms must be PDF.");
    if (!id && !up) throw new RuleError("Upload the PDF form.");
    const data = { name, fields, ...(up ? { fileData: new Uint8Array(up.data), fileName: up.fileName } : {}) };
    const row = id ? await db.hiringForm.update({ where: { id }, data }) : await db.hiringForm.create({ data: data as typeof data & { fileData: Uint8Array; fileName: string } });
    await audit(db, { userId: user.id, action: "HIRING_FORM_SAVED", entityType: "HiringForm", entityId: row.id, summary: `Hiring form “${name}” saved (${fields.length} fields)` });
    revalidateAll();
    return { ok: true, message: "Hiring form saved." };
  } catch (e) {
    if (e instanceof FileRejected) return { ok: false, error: e.message };
    return fail(e);
  }
}

/** Public: the applicant fills in and signs a hiring form online; the signed copy is kept. */
export async function signHiringForm(input: { token: string; applicationId: string; formId: string; values: Record<string, string>; signatureName: string }): Promise<ActionResult> {
  const link = await rawDb.applicationLink.findUnique({ where: { token: input.token }, select: { companyId: true } });
  return runAsCompany(link?.companyId ?? null, () => signHiringFormFor(input));
}

async function signHiringFormFor(input: { token: string; applicationId: string; formId: string; values: Record<string, string>; signatureName: string }): Promise<ActionResult> {
  try {
    const app = await db.driverApplication.findUniqueOrThrow({ where: { id: input.applicationId } });
    if (app.linkToken !== input.token) throw new RuleError("This link does not match the application.");
    if (input.signatureName.trim().length < 2) throw new RuleError("Type your full name to sign.");
    const form = await db.hiringForm.findUniqueOrThrow({ where: { id: input.formId } });
    const fields = fieldSchema.parse(form.fields);
    const pdf = await PDFDocument.load(form.fileData, { ignoreEncryption: true });
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const sig = await pdf.embedFont(StandardFonts.TimesRomanItalic);
    const signedAt = new Date();
    for (const fl of fields) {
      const page = pdf.getPages()[fl.page - 1];
      if (!page) continue;
      const text = fl.type === "signature" ? input.signatureName : fl.type === "date" ? (input.values[fl.key] || signedAt.toLocaleDateString("en-US")) : input.values[fl.key] ?? "";
      page.drawText(String(text).slice(0, 120), { x: fl.x, y: fl.y, size: fl.type === "signature" ? fl.size + 4 : fl.size, font: fl.type === "signature" ? sig : font, color: rgb(0.05, 0.1, 0.4) });
    }
    const last = pdf.getPages().at(-1)!;
    last.drawText(`Signed electronically by ${input.signatureName} on ${signedAt.toISOString()}`, { x: 30, y: 14, size: 7, font, color: rgb(0.4, 0.4, 0.4) });
    const bytes = new Uint8Array(await pdf.save());
    await db.hiringSubmission.upsert({
      where: { applicationId_formId: { applicationId: app.id, formId: form.id } },
      create: { applicationId: app.id, formId: form.id, values: input.values, signatureName: input.signatureName, signedAt, signedPdf: bytes },
      update: { values: input.values, signatureName: input.signatureName, signedAt, signedPdf: bytes },
    });
    await db.document.create({ data: { entityType: app.driverId ? "Driver" : "Application", entityId: app.driverId ?? app.id, category: "Other", name: `${form.name} — signed by ${input.signatureName}`, fileData: bytes, fileName: `${form.name}-signed.pdf`.replace(/[^\w.\- ]/g, "_"), fileSize: bytes.length, mimeType: "application/pdf" } });
    await audit(db, { userId: null, action: "HIRING_SIGNED", entityType: "DriverApplication", entityId: app.id, summary: `${input.signatureName} signed “${form.name}”` });
    return { ok: true, message: `“${form.name}” signed. Thank you.` };
  } catch (e) {
    return fail(e);
  }
}
