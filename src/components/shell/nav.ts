import {
  LayoutGrid, Package, Columns3, Users, Headphones, Truck, Container, BriefcaseBusiness,
  ReceiptText, Calculator, DollarSign, Fuel, Wrench, FileText, ChartColumn, Shield, Settings,
  type LucideIcon,
} from "lucide-react";
import type { Permission } from "@/lib/permissions";

export type BadgeKey = "openLoads" | "settlementsDue" | "unpaidInvoices";

export type NavItem = { href: string; label: string; icon: LucideIcon; perm: Permission; badge?: BadgeKey };
export type NavSection = { title: string; items: NavItem[] };

export const NAV: NavSection[] = [
  {
    title: "Operations",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutGrid, perm: "dashboard:view" },
      { href: "/loads", label: "Loads", icon: Package, perm: "loads:view", badge: "openLoads" },
      { href: "/dispatch", label: "Dispatch Board", icon: Columns3, perm: "dispatch" },
      { href: "/drivers", label: "Drivers", icon: Users, perm: "drivers:view" },
      { href: "/dispatchers", label: "Dispatchers", icon: Headphones, perm: "dispatchers:view" },
      { href: "/trucks", label: "Trucks", icon: Truck, perm: "fleet:view" },
      { href: "/trailers", label: "Trailers", icon: Container, perm: "fleet:view" },
      { href: "/customers", label: "Brokers & Shippers", icon: BriefcaseBusiness, perm: "customers:view" },
    ],
  },
  {
    title: "Finance & Accounting",
    items: [
      { href: "/settlements", label: "Driver Settlements", icon: ReceiptText, perm: "settlements:view", badge: "settlementsDue" },
      { href: "/accounting", label: "Accounting & AR", icon: Calculator, perm: "ar:view", badge: "unpaidInvoices" },
      { href: "/expenses", label: "Expenses", icon: DollarSign, perm: "expenses:view" },
      { href: "/fuel", label: "Fuel & Mileage", icon: Fuel, perm: "fuel:view" },
    ],
  },
  {
    title: "Fleet & Compliance",
    items: [
      { href: "/maintenance", label: "Maintenance", icon: Wrench, perm: "maintenance:view" },
      { href: "/documents", label: "Documents & FMCSA", icon: FileText, perm: "documents:view" },
      { href: "/reports", label: "Reports & Analytics", icon: ChartColumn, perm: "reports:view" },
    ],
  },
  {
    title: "System",
    items: [
      { href: "/users", label: "Users & Roles", icon: Shield, perm: "users:manage" },
      { href: "/settings", label: "Settings", icon: Settings, perm: "settings:manage" },
    ],
  },
];
