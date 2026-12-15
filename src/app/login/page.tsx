import { db } from "@/lib/db";
import { Logo } from "@/components/common/logo";
import { ShaderBackground } from "@/components/fx/shader-background";
import { FxProvider } from "@/components/fx/fx-provider";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in · Trucking ERP" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; expired?: string }> }) {
  const { next, expired } = await searchParams;
  const demo = process.env.ENABLE_DEMO_PERSONAS === "true";
  const company = await db.company.findFirst({ select: { name: true } });
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <ShaderBackground intensity={1} horizon={0.34} />
      <FxProvider />
      <div className="fx-page w-full max-w-md">
        <div className="mb-8 text-center">
          <Logo size={190} priority className="mx-auto mb-6 rounded-xl shadow-[0_20px_60px_-15px_rgb(212_255_58/0.35)] ring-1 ring-white/10" />
          <p className="mb-3 font-mono text-[11px] tracking-[0.2em] text-lime uppercase">{"// Fleet operating system"}</p>
          <h1 className="fx-shimmer text-4xl font-bold tracking-tight text-white">Trucking ERP</h1>
          <p className="mt-3 text-sm text-slate-400">Dispatch · Fleet · Settlements · Accounting</p>
        </div>
        {expired && (
          <p className="mb-4 rounded-lg border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-center text-sm text-amber-200">
            Your session ended because your password or access changed. Please sign in again.
          </p>
        )}
        <LoginForm next={next ?? ""} demo={demo} companyName={company?.name ?? ""} />
      </div>
    </main>
  );
}
