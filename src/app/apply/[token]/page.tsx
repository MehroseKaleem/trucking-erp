import { db } from "@/lib/db";
import { ApplyForm } from "./apply-form";

export const metadata = { title: "Driver application" };

/** Public online driver application (opened from a link the company sends). */
export default async function ApplyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [link, company, forms] = await Promise.all([
    db.applicationLink.findUnique({ where: { token } }),
    db.company.findFirst({ select: { name: true, phone: true } }),
    db.hiringForm.findMany({ where: { active: true }, select: { id: true, name: true, fields: true } }),
  ]);
  const ok = !!link && link.active && (!link.expiresAt || link.expiresAt > new Date());
  return (
    <main className="min-h-dvh bg-slate-100 px-4 py-8 text-slate-900">
      <div className="mx-auto max-w-2xl rounded-2xl bg-white p-6 shadow sm:p-8">
        <h1 className="text-2xl font-bold">{company?.name ?? "Driver"} application</h1>
        <p className="mt-1 text-sm text-slate-600">Independent contractor (1099) driver. Takes about 10 minutes.</p>
        {ok ? <ApplyForm token={token} forms={forms.map((f) => ({ id: f.id, name: f.name, fields: f.fields as { key: string; label: string; type: string }[] }))} /> : <p className="mt-6 rounded-lg bg-orange-50 p-4 text-orange-900">This link has expired. Please contact {company?.name}{company?.phone ? ` at ${company.phone}` : ""} for a new one.</p>}
      </div>
    </main>
  );
}
