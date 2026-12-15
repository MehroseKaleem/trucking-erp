"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Role } from "@prisma/client";
import { cn } from "@/lib/utils";
import { can, ROLE_PORTAL } from "@/lib/permissions";
import { NAV, type BadgeKey } from "./nav";

type Props = { role: Role; badges: Record<BadgeKey, number> };

function useVisibleNav(role: Role) {
  return NAV.map((s) => ({ ...s, items: s.items.filter((i) => can(role, i.perm)) })).filter((s) => s.items.length);
}

export function Sidebar({ role, badges }: Props) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const sections = useVisibleNav(role);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("terp.sidebar") === "collapsed");
    } catch {}
  }, []);
  const toggle = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem("terp.sidebar", c ? "open" : "collapsed");
      } catch {}
      return !c;
    });
  };

  return (
    <aside
      className={cn(
        "sticky top-16 hidden h-[calc(100dvh-4rem)] shrink-0 flex-col border-r border-white/[0.06] bg-navy/60 backdrop-blur-xl text-slate-300 transition-[width] md:flex",
        collapsed ? "w-[68px]" : "w-64",
      )}
    >
      <div className={cn("flex items-center border-b border-white/10 px-4 py-4", collapsed ? "justify-center" : "justify-between")}>
        {!collapsed && (
          <div>
            <p className="text-sm font-bold tracking-wide text-white">NAVIGATION</p>
            <p className="text-xs text-slate-400">{ROLE_PORTAL[role]}</p>
          </div>
        )}
        <button onClick={toggle} className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white" aria-label={collapsed ? "Expand menu" : "Collapse menu"}>
          {collapsed ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-2 [scrollbar-width:thin]">
        {sections.map((section) => (
          <div key={section.title} className="mb-3">
            {!collapsed && (
              <p className="px-4 pt-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{section.title}</p>
            )}
            {section.items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(item.href + "/");
              const count = item.badge ? badges[item.badge] : 0;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "relative flex items-center gap-3 px-4 py-2.5 text-sm transition-all duration-200",
                    active
                      ? "bg-gradient-to-r from-lime/[0.12] to-transparent font-semibold text-white before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-r before:bg-lime before:shadow-[0_0_14px_2px_rgb(212_255_58/0.6)]"
                      : "hover:bg-white/5 hover:text-white hover:translate-x-0.5",
                    collapsed && "justify-center px-0",
                  )}
                >
                  <Icon className={cn("size-[18px] shrink-0", active && "text-emerald-400")} />
                  {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                  {count > 0 &&
                    (collapsed ? (
                      <span className="absolute top-1.5 right-3 size-2 rounded-full bg-emerald-400" />
                    ) : (
                      <span className="rounded-md border border-white/15 bg-white/5 px-1.5 text-xs font-semibold text-slate-300">{count}</span>
                    ))}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {!collapsed && (
        <div className="flex items-center justify-between border-t border-white/10 px-4 py-3 text-xs text-slate-500">
          <span>USD ($) · Miles</span>
          <span className="font-mono">Central Time</span>
        </div>
      )}
    </aside>
  );
}

/** Phone width: the side menu becomes a scrollable row of tabs. */
export function MobileTabs({ role, badges }: Props) {
  const pathname = usePathname();
  const items = useVisibleNav(role).flatMap((s) => s.items);
  return (
    <nav className="sticky top-14 z-30 flex gap-1 overflow-x-auto border-b border-white/10 bg-navy/70 backdrop-blur-xl px-2 py-2 [scrollbar-width:none] md:hidden">
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(item.href + "/");
        const count = item.badge ? badges[item.badge] : 0;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap",
              active ? "bg-lime text-ink shadow-[0_0_16px_-2px_rgb(212_255_58/0.6)]" : "text-slate-300 hover:bg-white/10",
            )}
          >
            {item.label}
            {count > 0 && <span className={cn("rounded px-1 text-[10px] font-bold", active ? "bg-ink/80 text-lime" : "bg-white/15")}>{count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
