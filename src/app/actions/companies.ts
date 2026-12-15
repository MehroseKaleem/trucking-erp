"use server";

import bcrypt from "bcryptjs";
import { z } from "zod";
import { rawDb, runAsCompany, db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthError, getCurrentUser } from "@/lib/auth";
import { isPlatformAdmin } from "@/lib/platform";
import { type ActionResult, fail, invalid, reqText } from "@/lib/action-utils";

const schema = z.object({
  name: reqText("Company name"),
  dotNumber: z.string().trim().regex(/^\d{5,8}$/, "USDOT # is 5–8 digits"),
  mcNumber: z.string().trim().optional(),
  ownerName: reqText("Owner name"),
  ownerEmail: z.email("Invalid email"),
  ownerPassword: z.string().min(8, "At least 8 characters"),
});
export type CompanyCreateInput = z.input<typeof schema>;

/** Add a company with its first Owner sign-in. It starts empty, with the standard lists. Its data is kept apart. */
export async function createCompany(input: CompanyCreateInput): Promise<ActionResult> {
  try {
    const me = await getCurrentUser();
    if (!isPlatformAdmin(me)) throw new AuthError("Only a platform admin can add companies.");
    const parsed = schema.safeParse(input);
    if (!parsed.success) return invalid(parsed.error);
    const v = parsed.data;
    if (await rawDb.user.findUnique({ where: { email: v.ownerEmail.toLowerCase() } })) return { ok: false, error: "That email already signs in to a company.", fieldErrors: { ownerEmail: "Already used" } };
    const lists = await rawDb.listItem.findMany({ where: { companyId: me!.companyId } });
    const company = await rawDb.company.create({ data: { name: v.name, dotNumber: v.dotNumber, mcNumber: v.mcNumber || null, hosEnabled: false } });
    await runAsCompany(company.id, async () => {
      await db.listItem.createMany({ data: lists.map((l) => ({ kind: l.kind, code: l.code, label: l.label, sortOrder: l.sortOrder, active: l.active, system: l.system })) });
      const owner = await db.user.create({ data: { name: v.ownerName, email: v.ownerEmail.toLowerCase(), role: "OWNER", passwordHash: await bcrypt.hash(v.ownerPassword, 10) } });
      await audit(db, { userId: owner.id, action: "COMPANY_UPDATED", entityType: "Company", entityId: company.id, summary: `${v.name} added by ${me!.name}` });
    });
    return { ok: true, message: `${v.name} added. ${v.ownerEmail} can sign in now.` };
  } catch (e) {
    return fail(e);
  }
}
