import { db } from "@/lib/db";

export const metadata = { title: "SMS Text Messaging Policy" };

export default async function SmsPolicy() {
  const company = await db.company.findFirst({ select: { name: true, phone: true, email: true } });
  const name = company?.name ?? "The company";
  return (
    <main className="min-h-dvh bg-white px-4 py-10 text-slate-800">
      <article className="mx-auto max-w-2xl space-y-4 text-sm leading-relaxed">
        <h1 className="text-2xl font-bold text-slate-900">SMS Text Messaging Policy</h1>
        <p>{name} may send text messages to drivers, contractors and staff about loads, dispatch, pay statements, expiring papers and safety. Message frequency varies with your work.</p>
        <h2 className="font-semibold text-slate-900">Opting in</h2>
        <p>You agree to receive texts when you give us your mobile number on your team record, driver application or onboarding papers.</p>
        <h2 className="font-semibold text-slate-900">Opting out</h2>
        <p>Reply <b>STOP</b> to any message to stop texts. Reply <b>HELP</b> for help. Opting out does not affect your work with the company; we will reach you by phone or email instead.</p>
        <h2 className="font-semibold text-slate-900">Costs</h2>
        <p>Message and data rates may apply from your mobile carrier.</p>
        <h2 className="font-semibold text-slate-900">Privacy</h2>
        <p>We do not sell or share your mobile number with third parties for marketing. Numbers are used only to run the business.</p>
        <h2 className="font-semibold text-slate-900">Contact</h2>
        <p>{name}{company?.phone ? ` · ${company.phone}` : ""}{company?.email ? ` · ${company.email}` : ""}</p>
      </article>
    </main>
  );
}
