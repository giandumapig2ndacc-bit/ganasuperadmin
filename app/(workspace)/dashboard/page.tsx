import { redirect } from "next/navigation";
import { KpiCard } from "@/components/KpiCard";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
import { PillButton } from "@/components/ui/PillButton";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import { formatRevenueCompact, type ActivityLog } from "@/lib/types";

const EDITORIAL_BAR_PALETTE = ["#B86B11", "#1B6B52", "#2B4C7E", "#6B4E71"];

export default async function SuperAdminDashboardPage() {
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
      <header className="animate-reveal flex flex-col gap-3">
        <span className="w-fit rounded-full bg-[#EFE8DA] px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#B86B11] ring-1 ring-[#161412]/[0.08]">
          Command overview
        </span>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="font-serif text-[38px] font-normal leading-[1.04] tracking-[-0.03em] text-[#161412] sm:text-[50px]">
            Super Admin <em className="italic text-[#B86B11]">Dashboard</em>
          </h1>
          <p className="font-mono text-[11.5px] text-[#5F5950]">
            Cross-organization performance •{" "}
            {activityLogs[0]?.time_label === "Just now"
              ? "Updated just now"
              : activityLogs[0]?.time_label
              ? `Last activity ${activityLogs[0].time_label} ago`
              : "Live"}
          </p>
        </div>
      </header>

      {/* Asymmetrical Bento KPI Row */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="relative lg:col-span-5">
          <div
            aria-hidden="true"
            className="hidden md:block absolute -inset-1.5 -rotate-1 rounded-[30px] bg-[#B86B11]/[0.08] ring-1 ring-[#B86B11]/20"
          />
          <KpiCard
            featured
            delayMs={60}
            className="relative h-full"
            label="Total revenue"
            value={formatRevenueCompact(totalRevenueCents)}
            detail="↑ 12.4% this month"
            icon="dollar-sign"
          />
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3 lg:col-span-7">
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
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <DoubleBezel
          style={{ animationDelay: "240ms" }}
          className="animate-reveal xl:col-span-7"
          innerClassName="flex flex-col justify-between gap-6 p-6 sm:p-7"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-serif text-[22px] font-normal tracking-[-0.02em] text-[#161412]">
              Revenue by organization
            </h2>
            <span className="rounded-full bg-[#F2ECE0] px-3 py-1 font-mono text-[10.5px] text-[#5F5950]">
              YTD share
            </span>
          </div>

          <div className="flex flex-col gap-5 py-1">
            {sortedByRevenue.map((org, idx) => {
              const pct = Math.max(8, Math.round((org.revenue_cents / maxRevenue) * 90));
              const barColor = EDITORIAL_BAR_PALETTE[idx % EDITORIAL_BAR_PALETTE.length];
              return (
                <div key={org.id} className="flex items-center gap-4">
                  <span className="w-[135px] shrink-0 truncate text-[12.5px] font-medium text-[#161412] sm:w-[160px]">
                    {org.name}
                  </span>
                  <div className="h-[10px] flex-1 overflow-hidden rounded-full bg-[#EAE3D5]">
                    <div
                      className="animate-bar h-[10px] rounded-full"
                      style={{
                        width: `${pct}%`,
                        animationDelay: `${300 + idx * 80}ms`,
                        backgroundColor: barColor,
                      }}
                    />
                  </div>
                  <span className="w-[70px] shrink-0 text-right font-mono text-[12.5px] font-semibold tabular-nums text-[#161412]">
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
          innerClassName="flex flex-col gap-5 p-6 sm:p-7"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-serif text-[22px] font-normal tracking-[-0.02em] text-[#161412]">
              Recent activity
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F3EE] px-2.5 py-0.5 text-[10px] font-medium text-[#1B6B52]">
              <span className="size-1.5 rounded-full bg-[#1B6B52]" />
              Live
            </span>
          </div>

          <div className="flex flex-col gap-2.5">
            {activityLogs.map((log, idx) => (
              <div
                key={log.id}
                className="flex items-center gap-3 rounded-[14px] bg-[#F5F1E8]/80 px-3.5 py-2.5 ring-1 ring-[#161412]/[0.06]"
              >
                <span
                  className="size-[7px] shrink-0 rounded-full"
                  style={{
                    backgroundColor: idx === 0 ? "#B86B11" : "#1B6B52",
                  }}
                />
                <p className="min-w-0 flex-1 text-[12px] font-normal text-[#161412]">
                  {log.message}
                </p>
                <span className="shrink-0 font-mono text-[10.5px] text-[#5F5950]">
                  {log.time_label}
                </span>
              </div>
            ))}
          </div>
        </DoubleBezel>
      </section>

      {/* Organization Bento Cards */}
      <section className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {organizations.map((org, idx) => (
          <DoubleBezel
            key={org.id}
            style={{ animationDelay: `${340 + idx * 60}ms` }}
            className="animate-reveal transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-0.5"
            innerClassName="flex flex-col justify-between gap-5 p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h3 className="font-serif text-[21px] font-normal leading-snug tracking-[-0.01em] text-[#161412]">
                  {org.name}
                </h3>
                <p className="text-[11.5px] font-normal text-[#5F5950]">{org.tagline}</p>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${
                  org.status === "ACTIVE"
                    ? "bg-[#E7F3EE] text-[#1B6B52] ring-1 ring-[#1B6B52]/15"
                    : "bg-[#EAE3D5] text-[#5F5950]"
                }`}
              >
                {org.status}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-[16px] bg-[#F5F1E8] p-3.5 ring-1 ring-[#161412]/[0.06]">
              <div className="flex flex-col gap-1">
                <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[#8B8378]">
                  Revenue
                </span>
                <span className="font-mono text-[14px] font-semibold tabular-nums text-[#161412]">
                  {formatRevenueCompact(org.revenue_cents)}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[#8B8378]">
                  Customers
                </span>
                <span className="font-mono text-[14px] font-semibold tabular-nums text-[#161412]">
                  {org.customers_count}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[#8B8378]">
                  Closed
                </span>
                <span className="font-mono text-[14px] font-semibold tabular-nums text-[#161412]">
                  {org.closed_deals_count}
                </span>
              </div>
            </div>

            <div>
              <PillButton href={`/orgs/${org.slug}`} variant="primary">
                View Dashboard
              </PillButton>
            </div>
          </DoubleBezel>
        ))}
      </section>
    </>
  );
}
