import { Logo } from "@/components/common/logo";
import { ShaderBackground } from "@/components/fx/shader-background";

export function Splash() {
  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-ink px-6 text-center">
      <ShaderBackground intensity={1} horizon={0.32} />
      <div className="relative">
        <Logo size={120} priority className="mx-auto mb-10 rounded-xl ring-1 ring-white/10" />
        <div className="relative mx-auto size-16 [perspective:400px]">
          <div className="absolute inset-0 animate-spin rounded-full border-2 border-white/10 border-t-lime shadow-[0_0_30px_-6px_rgb(212_255_58/0.7)]" />
          <div className="absolute inset-2 animate-[spin_1.8s_linear_infinite_reverse] rounded-full border-2 border-transparent border-b-lime/60 [transform:rotateX(60deg)]" />
        </div>
        <p className="mt-10 text-xl font-semibold text-white">Starting USA Trucking ERP System…</p>
        <p className="mt-4 text-base text-slate-400">Connecting fleet telemetry and financial ledgers</p>
      </div>
    </div>
  );
}
