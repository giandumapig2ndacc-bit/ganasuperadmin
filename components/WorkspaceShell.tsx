"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { signOutAction } from "@/app/actions";
import type { IconKey, Organization, Profile } from "@/lib/types";

interface WorkspaceShellProps {
  profile: Profile;
  organizations: Organization[];
  children: React.ReactNode;
}

function getOrgNavIcon(iconKey: IconKey, active: boolean): string {
  switch (iconKey) {
    case "factory":
      return active ? "/icons/factory-active.svg" : "/icons/factory.svg";
    case "wrench":
      return active ? "/icons/wrench-active.svg" : "/icons/wrench.svg";
    case "car":
      return active ? "/icons/car-active.svg" : "/icons/car.svg";
    default:
      return active ? "/icons/building-2-active.svg" : "/icons/building-2.svg";
  }
}

export function WorkspaceShell({ profile, organizations, children }: WorkspaceShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isSuperAdmin = profile.role === "super_admin";
  const visibleOrgs = isSuperAdmin
    ? organizations
    : organizations.filter((org) => org.id === profile.organization_id);

  const navItems = [
    ...(isSuperAdmin
      ? [
          {
            href: "/dashboard",
            label: "Dashboard",
            icon: pathname === "/dashboard" ? "/icons/layout-dashboard-active.svg" : "/icons/layout-dashboard.svg",
            active: pathname === "/dashboard",
          },
          {
            href: "/organizations",
            label: "Organizations",
            icon: pathname === "/organizations" ? "/icons/building-2-active.svg" : "/icons/building-2.svg",
            active: pathname === "/organizations",
          },
          {
            href: "/products",
            label: "Consolidated Products",
            icon: pathname === "/products" ? "/icons/chart-column-stacked-active.svg" : "/icons/chart-column-stacked.svg",
            active: pathname === "/products",
          },
        ]
      : []),
    ...visibleOrgs.map((org) => {
      const href = `/orgs/${org.slug}`;
      const active = pathname === href;
      return {
        href,
        label: org.name,
        icon: getOrgNavIcon(org.icon_key, active),
        active,
      };
    }),
  ];

  const sidebarContent = (
    <div className="flex h-full w-[252px] flex-col gap-[28px] border-r border-[#253650] bg-[#0a1425] px-[20px] pb-[24px] pt-[28px]">
      <div className="flex items-center justify-between">
        <Link
          href={isSuperAdmin ? "/dashboard" : visibleOrgs[0] ? `/orgs/${visibleOrgs[0].slug}` : "/login"}
          className="flex items-center gap-[12px]"
          onClick={() => setMobileOpen(false)}
        >
          <div className="flex size-[38px] shrink-0 items-center justify-center rounded-[10px] bg-[#f5a524]">
            <span className="text-[17px] font-extrabold leading-none text-[#07101f]">SD</span>
          </div>
          <div className="flex flex-col gap-[2px]">
            <span className="text-[16px] font-normal leading-none text-[#f4f7fb]">System Design</span>
            <span className="text-[10px] font-normal uppercase leading-none text-[#f5a524]">
              Admin command
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-md p-1 text-[#91a0b7] hover:text-[#f4f7fb] lg:hidden"
          aria-label="Close navigation"
        >
          ✕
        </button>
      </div>

      <nav className="flex flex-col gap-[6px]" aria-label="Primary navigation">
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setMobileOpen(false)}
            className={`flex h-[44px] w-full items-center gap-[12px] rounded-[10px] px-[12px] text-[13px] transition-colors ${
              item.active
                ? "border-l-[3px] border-[#f5a524] bg-[#3b2a14] font-bold text-[#f4f7fb]"
                : "bg-[#0a1425] font-medium text-[#91a0b7] hover:bg-[#0e1a2d] hover:text-[#f4f7fb]"
            }`}
          >
            <img src={item.icon} alt="" width={17} height={17} className="shrink-0" />
            <span className="truncate">{item.label}</span>
          </Link>
        ))}
      </nav>

      <div className="flex flex-col gap-[5px] rounded-[10px] bg-[#0e1a2d] p-[14px]">
        <p className="text-[10px] font-normal uppercase leading-none text-[#f5a524]">
          {isSuperAdmin ? "Super admin" : "Org admin"}
        </p>
        <p className="truncate text-[13px] font-normal text-[#f4f7fb]">{profile.full_name}</p>
        <p className="truncate text-[11px] font-normal text-[#91a0b7]">{profile.email}</p>
        <form action={signOutAction} className="pt-1">
          <button
            type="submit"
            className="cursor-pointer text-[11px] font-medium text-[#607089] transition-colors hover:text-[#f5a524]"
          >
            Sign out →
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full bg-[#07101f]">
      {/* Desktop sidebar */}
      <aside className="hidden shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full">{sidebarContent}</aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile header bar */}
        <header className="flex items-center justify-between border-b border-[#253650] bg-[#0a1425] px-4 py-3 lg:hidden">
          <div className="flex items-center gap-3">
            <div className="flex size-8 items-center justify-center rounded-[8px] bg-[#f5a524]">
              <span className="text-[14px] font-extrabold text-[#07101f]">SD</span>
            </div>
            <span className="text-[15px] font-medium text-[#f4f7fb]">System Design</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-[8px] border border-[#253650] bg-[#132238] px-3 py-1.5 text-[12px] font-medium text-[#f4f7fb]"
          >
            Menu
          </button>
        </header>

        <main className="mx-auto flex w-full max-w-[1188px] flex-1 flex-col gap-[24px] px-4 pb-[48px] pt-[24px] sm:px-[34px] sm:pt-[30px]">
          {children}
        </main>
      </div>
    </div>
  );
}
