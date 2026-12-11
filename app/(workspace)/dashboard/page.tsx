import { Suspense } from "react";
import { redirect } from "next/navigation";
import { KpiCard } from "@/components/KpiCard";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
import { PillButton } from "@/components/ui/PillButton";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import { formatRevenueCompact, type ActivityLog } from "@/lib/types";

async function DashboardContent() {
  const { supabase, profile, organizations } = await requireWorkspaceContext();

  if (profile.role !== "super_admin") {
    const ownOrg = organizations.find((o) => o.id === profile.organization_id);
    redirect(ownOrg ? `/orgs/${ownOrg.slug}` : "/login");
  }

  const { data: logsData } = await supabase
    .from("activity_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(6);

  const activityLogs = (logsData ?? []) as ActivityLog[];

  const totalRevenueCents = organizations.reduce((sum, org) => sum + org.revenue_cents, 0);
  const totalCustomers = organizations.reduce((sum, org) => sum + org.customers_count, 0);
  const totalClosedDeals = organizations.reduce((sum, org) => sum + org.closed_deals_count, 0);
  const activeOrgsCount = organizations.filter((org) => org.status === "ACTIVE").length;

  const sortedByRevenue = [...organizations].sort((a, b) => b.revenue_cents - a.revenue_cents);
  const maxRevenue = Math.max(1, ...sortedByRevenue.map((o) => o.revenue_cents));

  return (
    <>
      <header className="animate-reveal flex flex-col gap-2">
        <span className="w-fit rounded-full bg-[#2e200f] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f5a524] ring-1 ring-[#f5a524]/25">
          Command overview
        </span>
        <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-[#f4f7fb] sm:text-[34px]">
          Super Admin Dashboard
        </h1>
        <p className="text-[14px] font-normal text-[#91a0b7]">
          Cross-organization performance •{" "}
          {activityLogs[0]?.time_label === "Just now"
            ? "Updated just now"
            : activityLogs[0]?.time_label
            ? `Last activity ${activityLogs[0].time_label} ago`
            : "Live"}
        </p>
      </header>

      {/* Asymmetrical Bento KPI Row */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <KpiCard
          featured
          delayMs={60}
          className="lg:col-span-5"
          label="Total revenue"
          value={formatRevenueCompact(totalRevenueCents)}
          detail="↑ 12.4% this month"
          icon="dollar-sign"
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-7">
          <KpiCard
            delayMs={110}
            label="Total customers"
            value={totalCustomers.toLocaleString("en-US")}
            detail="↑ 28 net new"
            icon="users"
          />
          <KpiCard
            delayMs={160}
            label="Closed deals"
            value={totalClosedDeals.toLocaleString("en-US")}
            detail="↑ 9.8% conversion"
            icon="check-circle"
          />
          <KpiCard
            delayMs={210}
            label="Organizations"
            value={`${activeOrgsCount} active`}
            detail="All systems healthy"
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
            <span className="font-mono text-[11px] text-[#607089]">YTD share</span>
          </div>

          <div className="flex flex-col gap-5 py-2">
            {sortedByRevenue.map((org, idx) => {
              const pct = Math.max(8, Math.round((org.revenue_cents / maxRevenue) * 90));
              return (
                <div key={org.id} className="flex items-center gap-3.5">
                  <span className="w-[130px] shrink-0 truncate text-[12px] font-medium text-[#91a0b7] sm:w-[155px]">
                    {org.name}
                  </span>
                  <div className="h-[9px] flex-1 overflow-hidden rounded-full bg-[#132138] ring-1 ring-white/[0.04]">
                    <div
                      className="animate-bar h-[9px] rounded-full"
                      style={{
                        width: `${pct}%`,
                        animationDelay: `${300 + idx * 80}ms`,
                        backgroundColor: org.accent_color || "#f5a524",
                      }}
                    />
                  </div>
                  <span className="w-[68px] shrink-0 text-right font-mono text-[12px] font-semibold tabular-nums text-[#f4f7fb]">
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
            {activityLogs.map((log) => (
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
        {organizations.map((org, idx) => (
          <DoubleBezel
            key={org.id}
            style={{ animationDelay: `${340 + idx * 60}ms` }}
            className="animate-reveal transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-0.5"
            innerClassName="flex flex-col justify-between gap-5 p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h3 className="text-[16px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
                  {org.name}
                </h3>
                <p className="text-[11px] font-normal text-[#91a0b7]">{org.tagline}</p>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] ${
                  org.status === "ACTIVE"
                    ? "bg-[#0f2f25] text-[#32d583] ring-1 ring-[#32d583]/25"
                    : "bg-[#132138] text-[#91a0b7] ring-1 ring-white/[0.08]"
                }`}
              >
                {org.status}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-[14px] bg-[#060c18] p-3 ring-1 ring-white/[0.05]">
              <div className="flex flex-col gap-1">
                <span className="text-[9px] font-medium uppercase tracking-[0.14em] text-[#607089]">
                  Revenue
                </span>
                <span className="font-mono text-[14px] font-semibold tabular-nums text-[#f4f7fb]">
                  {formatRevenueCompact(org.revenue_cents)}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[9px] font-medium uppercase tracking-[0.14em] text-[#607089]">
                  Customers
                </span>
                <span className="font-mono text-[14px] font-semibold tabular-nums text-[#f4f7fb]">
                  {org.customers_count}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[9px] font-medium uppercase tracking-[0.14em] text-[#607089]">
                  Closed
                </span>
                <span className="font-mono text-[14px] font-semibold tabular-nums text-[#f4f7fb]">
                  {org.closed_deals_count}
                </span>
              </div>
            </div>

            <div>
              <PillButton href={`/orgs/${org.slug}`} variant="secondary">
                View Dashboard
              </PillButton>
            </div>
          </DoubleBezel>
        ))}
      </section>
    </>
  );
}

export default function SuperAdminDashboardPage() {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}
