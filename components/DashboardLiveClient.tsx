"use client";

import { useMemo } from "react";
import { KpiCard } from "@/components/KpiCard";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
import { LiveSyncBadge, useToyotaLive } from "@/components/ui/LiveSyncBadge";
import { PillButton } from "@/components/ui/PillButton";
import type { ToyotaLiveResult } from "@/lib/toyota-metrics";
import { formatRevenueCompact, type ActivityLog, type Organization } from "@/lib/types";

interface DashboardLiveClientProps {
  organizations: Organization[];
  activityLogs: ActivityLog[];
  initialToyotaLive: ToyotaLiveResult;
}

export function DashboardLiveClient({
  organizations,
  activityLogs,
  initialToyotaLive,
}: DashboardLiveClientProps) {
  const { live, refreshing, refresh } = useToyotaLive(initialToyotaLive, true);

  const mergedOrganizations = useMemo(() => {
    const snap = live?.connected ? live.snapshot : null;
    if (!snap) return organizations;

    return organizations.map((org) => {
      if (org.slug !== "toyota-dealership") return org;
      return {
        ...org,
        revenue_cents: snap.revenueCents,
        customers_count: snap.customersCount,
        closed_deals_count: snap.closedDealsCount,
      };
    });
  }, [organizations, live]);

  const mergedActivityLogs = useMemo(() => {
    const snap = live?.connected ? live.snapshot : null;
    if (!snap || snap.activities.length === 0) return activityLogs;
    return [...snap.activities.slice(0, 3), ...activityLogs].slice(0, 6);
  }, [activityLogs, live]);

  const totalRevenueCents = mergedOrganizations.reduce((sum, org) => sum + org.revenue_cents, 0);
  const totalCustomers = mergedOrganizations.reduce((sum, org) => sum + org.customers_count, 0);
  const totalClosedDeals = mergedOrganizations.reduce((sum, org) => sum + org.closed_deals_count, 0);
  const activeOrgsCount = mergedOrganizations.filter((org) => org.status === "ACTIVE").length;

  const sortedByRevenue = [...mergedOrganizations].sort(
    (a, b) => b.revenue_cents - a.revenue_cents
  );
  const maxRevenue = Math.max(1, ...sortedByRevenue.map((o) => o.revenue_cents));

  return (
    <>
      <header className="animate-reveal flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <span className="w-fit rounded-full bg-[#2e200f] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f5a524] ring-1 ring-[#f5a524]/25">
            Command overview
          </span>
          <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-[#f4f7fb] sm:text-[34px]">
            Super Admin Dashboard
          </h1>
          <p className="text-[14px] font-normal text-[#91a0b7]">
            Cross-organization performance •{" "}
            {live?.connected
              ? "Toyota Dealership live feed active"
              : mergedActivityLogs[0]?.time_label === "Just now"
              ? "Updated just now"
              : mergedActivityLogs[0]?.time_label
              ? `Last activity ${mergedActivityLogs[0].time_label} ago`
              : "Live"}
          </p>
        </div>

        <LiveSyncBadge live={live} refreshing={refreshing} onRefresh={refresh} />
      </header>

      {/* Asymmetrical Bento KPI Row */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <KpiCard
          featured
          delayMs={60}
          className="xl:col-span-5"
          label="Total revenue"
          value={formatRevenueCompact(totalRevenueCents)}
          detail={
            live?.connected && live.snapshot
              ? `Toyota live: ${formatRevenueCompact(live.snapshot.revenueCents)}`
              : "↑ 12.4% this month"
          }
          icon="dollar-sign"
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 xl:col-span-7">
          <KpiCard
            delayMs={110}
            label="Total customers"
            value={totalCustomers.toLocaleString("en-US")}
            detail="Across all orgs"
            icon="users"
          />
          <KpiCard
            delayMs={160}
            label="Closed deals"
            value={totalClosedDeals.toLocaleString("en-US")}
            detail={
              live?.connected && live.snapshot
                ? `${live.snapshot.closeRatePct}% Toyota close rate`
                : "↑ 9.8% conversion"
            }
            icon="check-circle"
          />
          <KpiCard
            delayMs={210}
            label="Organizations"
            value={`${activeOrgsCount} active`}
            detail={live?.connected ? "1 live external sync" : "All systems healthy"}
            icon="building-amber"
          />
        </div>
      </section>

      {/* Asymmetrical Bento Operations Row */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <DoubleBezel
          style={{ animationDelay: "240ms" }}
          className="animate-reveal xl:col-span-7"
          innerClassName="flex flex-col justify-between gap-5 p-6"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
              Revenue by organization
            </h2>
            <span className="font-mono text-[11px] text-[#607089]">PHP rollup</span>
          </div>

          <div className="flex flex-col gap-5 py-2">
            {sortedByRevenue.map((org, idx) => {
              const pct = Math.max(8, Math.round((org.revenue_cents / maxRevenue) * 90));
              return (
                <div key={org.id} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3.5">
                  <div className="flex items-center justify-between gap-2 sm:w-[155px] sm:shrink-0">
                    <span className="truncate text-[12px] font-medium text-[#91a0b7]">
                      {org.name}
                    </span>
                    <span className="font-mono text-[12px] font-semibold tabular-nums text-[#f4f7fb] sm:hidden">
                      {formatRevenueCompact(org.revenue_cents)}
                    </span>
                  </div>
                  <div className="h-[9px] w-full overflow-hidden rounded-full bg-[#132138] ring-1 ring-white/[0.04] sm:flex-1">
                    <div
                      className="animate-bar h-[9px] rounded-full"
                      style={{
                        width: `${pct}%`,
                        animationDelay: `${300 + idx * 80}ms`,
                        backgroundColor: org.accent_color || "#f5a524",
                      }}
                    />
                  </div>
                  <span className="hidden w-[84px] shrink-0 text-right font-mono text-[12px] font-semibold tabular-nums text-[#f4f7fb] sm:block">
                    {formatRevenueCompact(org.revenue_cents)}
                  </span>
                </div>
              );
            })}
          </div>
        </DoubleBezel>

        <DoubleBezel
          style={{ animationDelay: "290ms" }}
          className="animate-reveal xl:col-span-5"
          innerClassName="flex flex-col gap-4 p-6"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
              Recent activity
            </h2>
            <span className="size-2 rounded-full bg-[#32d583]" />
          </div>

          <div className="flex flex-col gap-2.5">
            {mergedActivityLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-center gap-3 rounded-[12px] bg-white/[0.02] px-3 py-2.5 ring-1 ring-white/[0.04]"
              >
                <span
                  className="size-[7px] shrink-0 rounded-full"
                  style={{ backgroundColor: log.indicator_color || "#60a5fa" }}
                />
                <p className="min-w-0 flex-1 text-[11.5px] font-normal text-[#91a0b7]">
                  {log.message}
                </p>
                <span className="shrink-0 font-mono text-[10px] text-[#607089]">
                  {log.time_label}
                </span>
              </div>
            ))}
          </div>
        </DoubleBezel>
      </section>

      {/* Organization Bento Cards */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {mergedOrganizations.map((org, idx) => {
          const isLiveToyota = org.slug === "toyota-dealership" && live?.connected;
          return (
            <DoubleBezel
              key={org.id}
              style={{ animationDelay: `${340 + idx * 60}ms` }}
              className="animate-reveal min-w-0 transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-0.5"
              innerClassName="flex min-w-0 flex-col justify-between gap-5 p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[16px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
                      {org.name}
                    </h3>
                    {isLiveToyota && (
                      <span className="rounded-full bg-[#2e200f] px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.12em] text-[#f5a524] ring-1 ring-[#f5a524]/30">
                        LIVE
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-normal text-[#91a0b7]">{org.tagline}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] ${
                    org.status === "ACTIVE"
                      ? "bg-[#0f2f25] text-[#32d583] ring-1 ring-[#32d583]/25"
                      : "bg-[#132138] text-[#91a0b7] ring-1 ring-white/[0.08]"
                  }`}
                >
                  {org.status}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-[14px] bg-[#060c18] p-3 ring-1 ring-white/[0.05]">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-[9px] font-medium uppercase tracking-[0.14em] text-[#607089]">
                    Revenue
                  </span>
                  <span className="truncate font-mono text-[13px] font-semibold tabular-nums text-[#f4f7fb]">
                    {formatRevenueCompact(org.revenue_cents)}
                  </span>
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-[9px] font-medium uppercase tracking-[0.14em] text-[#607089]">
                    Customers
                  </span>
                  <span className="font-mono text-[13px] font-semibold tabular-nums text-[#f4f7fb]">
                    {org.customers_count}
                  </span>
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-[9px] font-medium uppercase tracking-[0.14em] text-[#607089]">
                    Closed
                  </span>
                  <span className="font-mono text-[13px] font-semibold tabular-nums text-[#f4f7fb]">
                    {org.closed_deals_count}
                  </span>
                </div>
              </div>

              <div>
                <PillButton href={`/orgs/${org.slug}`} variant="secondary" className="w-full sm:w-auto">
                  View Dashboard
                </PillButton>
              </div>
            </DoubleBezel>
          );
        })}
      </section>
    </>
  );
}
