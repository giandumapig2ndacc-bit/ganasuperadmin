"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { signOutAction } from "@/app/actions";
import { ToastProvider } from "@/components/ui/ToastProvider";
import type { IconKey, Organization, Profile } from "@/lib/types";

interface WorkspaceShellProps {
  profile: Profile;
  isSuperAdmin: boolean;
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

export function WorkspaceShell({
  profile,
  isSuperAdmin,
  organizations,
  children,
}: WorkspaceShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const closeOnPop = () => setMobileOpen(false);
    window.addEventListener("popstate", closeOnPop);
    return () => window.removeEventListener("popstate", closeOnPop);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileOpen]);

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
          {
            href: "/olap",
            label: "Sales Cube",
            icon: pathname === "/olap" ? "/icons/chart-column-stacked-active.svg" : "/icons/chart-column-stacked.svg",
            active: pathname === "/olap",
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

  const brandHref = isSuperAdmin
    ? "/dashboard"
    : visibleOrgs[0]
    ? `/orgs/${visibleOrgs[0].slug}`
    : "/login";

  return (
    <ToastProvider>
      <div className="relative flex min-h-[100dvh] w-full flex-col bg-[#050a14] lg:flex-row">
        {/* Fixed non-scrolling ambient radial mesh & subtle film grain */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background:
              "radial-gradient(circle at 8% 8%, rgba(245,165,36,0.065), transparent 38%), radial-gradient(circle at 92% 92%, rgba(96,165,250,0.055), transparent 40%)",
          }}
        >
          <div className="bg-grain-fixed absolute inset-0 opacity-[0.025]" />
        </div>

        {/* Desktop Detached Double-Bezel Sidebar Rail */}
        <aside className="relative z-10 hidden shrink-0 lg:block lg:py-3.5 lg:pl-3.5">
          <div className="sticky top-3.5 flex h-[calc(100dvh-1.75rem)] w-[224px] flex-col rounded-[26px] bg-white/[0.03] p-[5px] ring-1 ring-white/[0.08] xl:w-[244px]">
            <div className="flex h-full flex-col gap-4 overflow-hidden rounded-[21px] bg-[#091220]/95 px-3.5 py-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
              <Link href={brandHref} className="group flex shrink-0 items-center gap-3 px-1">
                <div className="flex size-[36px] shrink-0 items-center justify-center rounded-[11px] bg-[#f5a524] shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-105">
                  <span className="text-[15px] font-extrabold leading-none text-[#07101f]">
                    SD
                  </span>
                </div>
                <div className="flex flex-col gap-[2px]">
                  <span className="text-[14.5px] font-semibold tracking-[-0.02em] text-[#f4f7fb]">
                    System Design
                  </span>
                  <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-[#f5a524]">
                    Admin command
                  </span>
                </div>
              </Link>

              <nav className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-0.5" aria-label="Primary navigation">
                {navItems.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex h-[38px] w-full shrink-0 items-center gap-2.5 rounded-full px-3 text-[12.5px] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98] ${
                      item.active
                        ? "bg-[#2e200f] font-semibold text-[#f4f7fb] ring-1 ring-[#f5a524]/35 shadow-[inset_0_1px_0_rgba(245,165,36,0.18)]"
                        : "font-medium text-[#91a0b7] hover:bg-white/[0.04] hover:text-[#f4f7fb]"
                    }`}
                  >
                    <img src={item.icon} alt="" width={16} height={16} className="shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                ))}
              </nav>

              <div className="mt-auto shrink-0 rounded-[16px] bg-white/[0.025] p-1 ring-1 ring-white/[0.06]">
                <div className="flex flex-col gap-0.5 rounded-[12px] bg-[#0c1627] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                  <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-[#f5a524]">
                    {isSuperAdmin ? "Super admin" : "Org admin"}
                  </p>
                  <p className="truncate text-[12.5px] font-semibold text-[#f4f7fb]">
                    {profile.full_name}
                  </p>
                  <p className="truncate font-mono text-[10.5px] text-[#91a0b7]">{profile.email}</p>
                  <form action={signOutAction} className="pt-1.5">
                    <button
                      type="submit"
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-[#91a0b7] ring-1 ring-white/[0.07] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-white/[0.08] hover:text-[#f5a524] active:scale-[0.97]"
                    >
                      <span>Sign out</span>
                      <span aria-hidden="true">↗</span>
                    </button>
                  </form>
                </div>
              </div>
            </div>
          </div>
        </aside>

        {/* Mobile & Tablet Detached Fluid Island Header */}
        <header className="sticky top-3 z-40 mx-auto mt-3 flex w-[calc(100%-2rem)] max-w-[1600px] items-center justify-between rounded-full bg-[#0a1322]/85 px-3 py-2 ring-1 ring-white/[0.1] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] sm:w-[calc(100%-3rem)] lg:hidden">
          <Link href={brandHref} onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5 pl-1">
            <div className="flex size-8 items-center justify-center rounded-full bg-[#f5a524]">
              <span className="text-[13px] font-extrabold text-[#07101f]">SD</span>
            </div>
            <span className="text-[14px] font-semibold tracking-[-0.02em] text-[#f4f7fb]">
              System Design
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={mobileOpen}
            className="relative flex size-9 cursor-pointer items-center justify-center rounded-full bg-white/[0.06] ring-1 ring-white/[0.1] transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-95"
          >
            <span
              className={`absolute h-[1.5px] w-4 rounded-full bg-[#f4f7fb] transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                mobileOpen ? "translate-y-0 rotate-45" : "-translate-y-[3.5px] rotate-0"
              }`}
            />
            <span
              className={`absolute h-[1.5px] w-4 rounded-full bg-[#f4f7fb] transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                mobileOpen ? "translate-y-0 -rotate-45" : "translate-y-[3.5px] rotate-0"
              }`}
            />
          </button>
        </header>

        {/* Mobile Full-Screen Modal Overlay with Staggered Mask Reveal */}
        <div
          className={`fixed inset-0 z-30 flex flex-col justify-between gap-6 overflow-y-auto bg-[#050a14]/92 px-6 pb-8 pt-20 backdrop-blur-3xl transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] lg:hidden ${
            mobileOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
          }`}
          aria-hidden={!mobileOpen}
        >
          <nav className="flex flex-col gap-2" aria-label="Mobile navigation">
            {navItems.map((item, idx) => (
              <div key={item.href} className="overflow-hidden">
                <Link
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  style={{ transitionDelay: mobileOpen ? `${idx * 45}ms` : "0ms" }}
                  className={`flex h-12 items-center gap-3 rounded-full px-5 text-[15px] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                    mobileOpen ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"
                  } ${
                    item.active
                      ? "bg-[#2e200f] font-semibold text-[#f4f7fb] ring-1 ring-[#f5a524]/35"
                      : "bg-white/[0.03] font-medium text-[#91a0b7] ring-1 ring-white/[0.06]"
                  }`}
                >
                  <img src={item.icon} alt="" width={17} height={17} className="shrink-0" />
                  <span>{item.label}</span>
                </Link>
              </div>
            ))}
          </nav>

          <div
            style={{ transitionDelay: mobileOpen ? `${navItems.length * 45}ms` : "0ms" }}
            className={`rounded-[22px] bg-white/[0.03] p-1 ring-1 ring-white/[0.08] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
              mobileOpen ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"
            }`}
          >
            <div className="flex items-center justify-between gap-3 rounded-[18px] bg-[#0a1322] p-4">
              <div className="min-w-0">
                <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-[#f5a524]">
                  {isSuperAdmin ? "Super admin" : "Org admin"}
                </p>
                <p className="truncate text-[14px] font-semibold text-[#f4f7fb]">
                  {profile.full_name}
                </p>
                <p className="truncate font-mono text-[11px] text-[#91a0b7]">{profile.email}</p>
              </div>
              <form action={signOutAction}>
                <button
                  type="submit"
                  className="shrink-0 cursor-pointer rounded-full bg-white/[0.06] px-4 py-2 text-[12px] font-semibold text-[#f4f7fb] ring-1 ring-white/[0.1]"
                >
                  Sign out
                </button>
              </form>
            </div>
          </div>
        </div>

        {/* Main Workspace Canvas (no z-index stacking context so fixed z-50 modals layer above the sticky z-40 header) */}
        <main className="relative mx-auto flex w-full max-w-[1600px] min-w-0 flex-1 flex-col gap-6 overflow-x-clip px-4 pb-16 pt-5 sm:gap-7 sm:px-6 sm:pt-7 lg:px-7 lg:py-7 xl:px-8">
          {children}
        </main>
      </div>
    </ToastProvider>
  );
}
