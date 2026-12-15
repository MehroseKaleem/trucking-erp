import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { rawDb } from "@/lib/db";
import { isPlatformAdmin } from "@/lib/platform";
import { CompaniesView } from "./companies-view";

export const metadata = { title: "Companies · Trucking ERP" };

export default async function CompaniesPage() {
  const user = await requireUser("settings:manage");
  if (!isPlatformAdmin(user)) redirect("/settings");
  const companies = await rawDb.company.findMany({ orderBy: { createdAt: "asc" } });
  const counts = await Promise.all(companies.map(async (c) => ({
    id: c.id,
    users: await rawDb.user.count({ where: { companyId: c.id } }),
    loads: await rawDb.load.count({ where: { companyId: c.id } }),
    trucks: await rawDb.truck.count({ where: { companyId: c.id } }),
  })));
  return <CompaniesView companies={companies.map((c) => ({ name: c.name, dotNumber: c.dotNumber, mcNumber: c.mcNumber, createdAt: c.createdAt.toISOString(), mine: c.id === user.companyId, ...counts.find((x) => x.id === c.id)!, id: c.id }))} />;
}
