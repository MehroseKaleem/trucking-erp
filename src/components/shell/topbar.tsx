"use client";

import { useTransition } from "react";
import { Logo } from "@/components/common/logo";
import Link from "next/link";
import { Building2, ChevronDown, LogOut, Smartphone, UserCircle, UserCheck } from "lucide-react";
import type { Role } from "@prisma/client";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ROLE_LABEL, ROLE_PERSONA } from "@/lib/permissions";
import { logout, switchPersona } from "@/app/actions/auth";
import { Splash } from "./splash";
import { NotificationBell } from "./notification-bell";
import { DocumentsButton } from "./documents-button";

type Persona = { id: string; name: string; role: Role };

const ROLE_TABS: Role[] = ["OWNER", "DISPATCHER", "DRIVER", "ACCOUNTANT", "FLEET"];

export function TopBar({
  company,
  user,
  personas,
  demo,
  unread = 0,
}: {
  company: { name: string; dotNumber: string };
  user: { id: string; name: string; role: Role };
  personas: Persona[];
  demo: boolean;
  unread?: number;
}) {
  const [pending, start] = useTransition();

  const go = (target: { userId?: string; role?: Role }) =>
    start(async () => {
      try {
        await switchPersona(target);
      } catch (e) {
        // redirect() throws a special error that Next handles; only surface real failures
        if (e instanceof Error && !e.message.includes("NEXT_REDIRECT")) toast.error(e.message);
      }
    });

  const openMobilePreview = () => {
    window.open(window.location.href, "terp-mobile", "width=400,height=820,menubar=no,toolbar=no,location=no");
  };

  return (
    <>
      {pending && <Splash />}
      <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-white/10 bg-navy/70 backdrop-blur-xl px-3 md:h-16 md:gap-4 md:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="Home">
          <Logo size={40} priority className="ring-1 ring-white/10 md:h-11 md:w-auto" />
          <span className="fx-shimmer hidden text-lg font-bold tracking-tight text-white sm:inline md:text-2xl">Trucking ERP</span>
        </Link>

        <div className="hidden h-10 max-w-[18rem] min-w-0 shrink items-center gap-2.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-sm font-medium text-slate-300 lg:flex">
          <Building2 className="size-4 shrink-0 text-slate-400" />
          <span className="truncate">
            {company.name} (DOT #{company.dotNumber})
          </span>
          <ChevronDown className="size-4 shrink-0 text-slate-400" />
        </div>

        {demo ? (
          <label className="relative hidden h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-sm sm:flex xl:max-w-[540px]">
            <UserCheck className="size-4 shrink-0 text-emerald-400" />
            <span className="shrink-0 text-slate-400">Persona:</span>
            <select
              value={user.id}
              onChange={(e) => go({ userId: e.target.value })}
              className="min-w-0 flex-1 cursor-pointer appearance-none truncate bg-transparent pr-6 font-semibold text-white outline-none [&>option]:text-slate-900"
            >
              {personas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {ROLE_PERSONA[p.role]}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 size-4 text-slate-400" />
          </label>
        ) : (
          <div className="hidden flex-1 text-sm text-slate-300 sm:block">
            <span className="font-semibold text-white">{user.name}</span> — {ROLE_PERSONA[user.role]}
          </div>
        )}

        <div className="ml-auto flex items-center gap-2">
          {demo && (
            // Phone: compact persona picker (the full selector needs more width).
            <label className="relative flex size-9 items-center justify-center rounded-lg border border-white/10 text-emerald-400 sm:hidden" title="Switch persona">
              <UserCheck className="size-4" />
              <select
                aria-label="Switch persona"
                value={user.id}
                onChange={(e) => go({ userId: e.target.value })}
                className="absolute inset-0 cursor-pointer opacity-0"
              >
                {personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {ROLE_PERSONA[p.role]}
                  </option>
                ))}
              </select>
            </label>
          )}
          {demo && (
            <div className="hidden items-center rounded-lg border border-white/10 bg-white/[0.03] p-1 xl:flex">
              {ROLE_TABS.map((r) => (
                <button
                  key={r}
                  onClick={() => r !== user.role && go({ role: r })}
                  className={cn(
                    "rounded-md px-3 py-1 text-sm transition-colors",
                    r === user.role ? "bg-white/15 font-semibold text-white" : "text-slate-400 hover:text-white",
                  )}
                >
                  {ROLE_LABEL[r]}
                </button>
              ))}
            </div>
          )}
          <DocumentsButton />
          <NotificationBell initialUnread={unread} />
          <button
            onClick={openMobilePreview}
            title="Open mobile preview"
            className="hidden size-10 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:bg-white/10 hover:text-white md:flex"
          >
            <Smartphone className="size-4" />
          </button>
          <Link
            href="/account"
            title="My account"
            className="flex size-9 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:bg-white/10 hover:text-white md:size-10"
          >
            <UserCircle className="size-4" />
          </Link>
          <form action={logout}>
            <button title="Sign out" className="flex size-9 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:bg-white/10 hover:text-white md:size-10">
              <LogOut className="size-4" />
            </button>
          </form>
        </div>
      </header>
    </>
  );
}
