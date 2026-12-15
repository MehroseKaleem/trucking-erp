import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { LettersView } from "./letters-view";

export const metadata = { title: "Letters · Trucking ERP" };

const DEFAULT_TEMPLATES = [
  { name: "Termination notice", body: "[Today]\n\n[Full name]\n[Address]\n\nDear [First name],\n\nThis letter is to inform you that your independent contractor agreement with [Company name] ends effective [Effective date].\n\nYour final settlement will include all loads completed through that date, less any cash advance balance still owed. Please return any company property, fuel cards and papers by [Effective date].\n\nSincerely,\n\n\n[Company name]\n[Company phone]" },
  { name: "General notice", body: "[Today]\n\n[Full name]\n\nDear [First name],\n\n(Write the notice here.)\n\nThis notice is effective [Effective date].\n\nSincerely,\n\n[Company name]" },
];

export default async function LettersPage() {
  await requireUser("letters:manage");
  if ((await db.letterTemplate.count()) === 0) await db.letterTemplate.createMany({ data: DEFAULT_TEMPLATES });
  const [templates, letters, drivers, dispatchers, team] = await Promise.all([
    db.letterTemplate.findMany({ orderBy: { name: "asc" } }),
    db.letter.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
    db.driver.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.dispatcher.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.teamMember.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return <LettersView templates={templates} letters={letters} people={{ drivers, dispatchers, team }} />;
}
