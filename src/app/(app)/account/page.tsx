import { requireUser } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/permissions";
import { PageHeader } from "@/components/common/page-header";
import { PasswordForm } from "./password-form";

export const metadata = { title: "My Account · Trucking ERP" };

export default async function AccountPage() {
  const me = await requireUser();
  return (
    <>
      <PageHeader title="My Account" meta={[me.name, me.email, ROLE_LABEL[me.role]]} />
      <div className="max-w-xl rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-bold text-slate-900">Change Password</h2>
        <p className="mt-0.5 text-sm text-slate-500">Use at least 8 characters. You stay signed in on this device.</p>
        <PasswordForm impersonating={!!me.impersonatorId} />
      </div>
    </>
  );
}
