"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { signOutAction } from "@/app/actions";
import { ToastProvider } from "@/components/ui/ToastProvider";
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
  const [orgsMenuOpen, setOrgsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
        setOrgsMenuOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOrgsMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, []);

  const isSuperAdmin = profile.role === "super_admin";
  const visibleOrgs = isSuperAdmin
    ? organizations
    : organizations.filter((org) => org.id === profile.organization_id);

  const activeOrg = visibleOrgs.find((org) => pathname === `/orgs/${org.slug}`);

  const brandHref = isSuperAdmin
    ? "/dashboard"
    : visibleOrgs[0]
    ? `/orgs/${visibleOrgs[0].slug}`
    : "/login";

  const primaryLinks = isSuperAdmin
    ? [
        { href: "/dashboard", label: "Dashboard", active: pathname === "/dashboard" },
        { href: "/organizations", label: "Organizations", active: pathname === "/organizations" },
        { href: "/products", label: "Consolidated Products", active: pathname === "/products" },
      ]
    : visibleOrgs.map((org) => ({
        href: `/orgs/${org.slug}`,
        label: org.name,
        active: pathname === `/orgs/${org.slug}`,
      }));

  const mobileLinks = [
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

  return (
    <ToastProvider>
      <div className="relative flex min-h-[100dvh] w-full flex-col bg-[#F5F1E8]">
        {/* Fixed non-scrolling warm ambient light & subtle paper grain */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0"
          style={{
            background:
              "radial-gradient(circle at 12% 10%, rgba(184,107,17,0.08), transparent 40%), radial-gradient(circle at 88% 85%, rgba(27,107,82,0.06), transparent 42%)",
          }}
        >
          <div className="bg-paper-grain absolute inset-0 opacity-[0.03]" />
        </div>

        {/* Floating Fluid Island Top Navigation */}
        <header className="sticky top-5 z-40 mx-auto mt-5 flex w-[calc(100%-2rem)] max-w-[1160px] items-center justify-between gap-3 rounded-full bg-[#FFFDF9]/85 px-3 py-2 ring-1 ring-[#161412]/[0.09] backdrop-blur-xl shadow-[0_22px_50px_-24px_rgba(22,20,18,0.22),inset_0_1px_0_rgba(255,255,255,0.95)]">
          <Link href={brandHref} className="group flex shrink-0 items-center gap-2.5 pl-1">
            <div className="flex size-9 items-center justify-center rounded-full bg-[#161412] text-[#F5A524] transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-105">
              <span className="text-[13px] font-bold tracking-tight">SD</span>
            </div>
            <div className="flex flex-col leading-none">
              <span className="font-serif text-[17px] font-medium tracking-[-0.02em] text-[#161412]">
                System Design
              </span>
              <span className="text-[8.5px] font-semibold uppercase tracking-[0.22em] text-[#B86B11]">
                {isSuperAdmin ? "Super Admin" : "Workspace"}
              </span>
            </div>
          </Link>

          {/* Desktop Centered Nav Pills */}
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary navigation">
            {primaryLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-full px-4 py-2 text-[12.5px] font-medium transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98] ${
                  item.active
                    ? "bg-[#161412] text-[#F5F1E8] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
                    : "text-[#5F5950] hover:bg-[#161412]/[0.05] hover:text-[#161412]"
                }`}
              >
                {item.label}
              </Link>
            ))}

            {isSuperAdmin && (
              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setOrgsMenuOpen((prev) => !prev)}
                  aria-expanded={orgsMenuOpen}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-[12.5px] font-medium transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98] ${
                    activeOrg
                      ? "bg-[#161412] text-[#F5F1E8]"
                      : "text-[#5F5950] hover:bg-[#161412]/[0.05] hover:text-[#161412]"
                  }`}
                >
                  <span>{activeOrg ? activeOrg.name : "Workspaces"}</span>
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 12 12"
                    fill="none"
                    className={`transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                      orgsMenuOpen ? "rotate-180" : "rotate-0"
                    }`}
                  >
                    <path
                      d="M3 4.5L6 7.5L9 4.5"
                      stroke="currentColor"
                      strokeWidth="1.25"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                {orgsMenuOpen && (
                  <div className="animate-reveal absolute left-0 top-[calc(100%+12px)] w-[260px] rounded-[22px] bg-[#161412]/[0.05] p-1.5 ring-1 ring-[#161412]/[0.1] backdrop-blur-2xl">
                    <div className="flex flex-col gap-1 rounded-[17px] bg-[#FFFDF9] p-2 shadow-[0_24px_50px_-20px_rgba(22,20,18,0.28)]">
                      <span className="px-3 pb-1 pt-1.5 text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#8B8378]">
                        Organization Dashboards
                      </span>
                      {visibleOrgs.map((org) => {
                        const href = `/orgs/${org.slug}`;
                        const active = pathname === href;
                        return (
                          <Link
                            key={org.id}
                            href={href}
                            onClick={() => setOrgsMenuOpen(false)}
                            className={`flex items-center justify-between rounded-[12px] px-3 py-2 text-[12.5px] font-medium transition-colors ${
                              active
                                ? "bg-[#161412] text-[#F5F1E8]"
                                : "text-[#161412] hover:bg-[#F2ECE0]"
                            }`}
                          >
                            <span className="truncate">{org.name}</span>
                            <span className="text-[11px] opacity-60">↗</span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </nav>

          {/* Desktop Right User & Sign Out */}
          <div className="hidden items-center gap-2 lg:flex">
            <div className="flex items-center gap-2 rounded-full bg-[#F2ECE0] py-1 pl-3 pr-1.5 ring-1 ring-[#161412]/[0.08]">
              <span className="text-[11.5px] font-medium text-[#161412]">{profile.full_name}</span>
              <form action={signOutAction}>
                <button
                  type="submit"
                  className="cursor-pointer rounded-full bg-[#FFFDF9] px-3 py-1 text-[11px] font-medium text-[#5F5950] ring-1 ring-[#161412]/[0.08] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-[#161412] hover:text-[#F5F1E8] active:scale-[0.97]"
                >
                  Sign out
                </button>
              </form>
            </div>
          </div>

          {/* Mobile Morphing Hamburger */}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={mobileOpen}
            className="relative flex size-9 cursor-pointer items-center justify-center rounded-full bg-[#161412] text-[#F5F1E8] transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-95 lg:hidden"
          >
            <span
              className={`absolute h-[1.5px] w-4 rounded-full bg-[#F5F1E8] transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                mobileOpen ? "translate-y-0 rotate-45" : "-translate-y-[3.5px] rotate-0"
              }`}
            />
            <span
              className={`absolute h-[1.5px] w-4 rounded-full bg-[#F5F1E8] transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                mobileOpen ? "translate-y-0 -rotate-45" : "translate-y-[3.5px] rotate-0"
              }`}
            />
          </button>
        </header>

        {/* Mobile Full-Screen Editorial Overlay with Staggered Mask Reveal */}
        <div
          className={`fixed inset-0 z-30 flex flex-col justify-between bg-[#F5F1E8]/94 px-6 pb-8 pt-28 backdrop-blur-3xl transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] lg:hidden ${
            mobileOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
          }`}
          aria-hidden={!mobileOpen}
        >
          <nav className="flex flex-col gap-2.5" aria-label="Mobile navigation">
            {mobileLinks.map((item, idx) => (
              <div key={item.href} className="overflow-hidden">
                <Link
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  style={{ transitionDelay: mobileOpen ? `${idx * 45}ms` : "0ms" }}
                  className={`flex items-center justify-between rounded-full px-5 py-3.5 transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                    mobileOpen ? "translate-y-0 opacity-100" : "translate-y-10 opacity-0"
                  } ${
                    item.active
                      ? "bg-[#161412] text-[#F5F1E8]"
                      : "bg-[#FFFDF9] text-[#161412] ring-1 ring-[#161412]/[0.08]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex size-7 items-center justify-center rounded-full ${
                        item.active ? "bg-white/10" : "bg-[#161412]"
                      }`}
                    >
                      <img src={item.icon} alt="" width={14} height={14} className="shrink-0" />
                    </span>
                    <span className="font-serif text-[20px] font-normal tracking-[-0.01em]">
                      {item.label}
                    </span>
                  </div>
                  <span className="text-[13px] opacity-60">↗</span>
                </Link>
              </div>
            ))}
          </nav>

          <div
            style={{ transitionDelay: mobileOpen ? `${mobileLinks.length * 45}ms` : "0ms" }}
            className={`rounded-[24px] bg-[#161412]/[0.05] p-1.5 ring-1 ring-[#161412]/[0.08] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
              mobileOpen ? "translate-y-0 opacity-100" : "translate-y-10 opacity-0"
            }`}
          >
            <div className="flex items-center justify-between gap-3 rounded-[19px] bg-[#161412] p-4 text-[#F5F1E8]">
              <div className="min-w-0">
                <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#F5A524]">
                  {isSuperAdmin ? "Super admin" : "Org admin"}
                </p>
                <p className="truncate text-[14px] font-medium">{profile.full_name}</p>
                <p className="truncate font-mono text-[11px] text-[#C9C1B4]">{profile.email}</p>
              </div>
              <form action={signOutAction}>
                <button
                  type="submit"
                  className="shrink-0 cursor-pointer rounded-full bg-[#F5F1E8] px-4 py-2 text-[12px] font-semibold text-[#161412]"
                >
                  Sign out
                </button>
              </form>
            </div>
          </div>
        </div>

        {/* Breathable Main Editorial Canvas */}
        <main className="relative z-10 mx-auto flex w-full max-w-[1160px] min-w-0 flex-1 flex-col gap-10 px-4 pb-24 pt-10 sm:px-8 sm:pt-14">
          {children}
        </main>
      </div>
    </ToastProvider>
  );
}
