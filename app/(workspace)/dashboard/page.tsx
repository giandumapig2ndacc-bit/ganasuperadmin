import Link from "next/link";
import { redirect } from "next/navigation";
import { KpiCard } from "@/components/KpiCard";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import { formatRevenueCompact, type ActivityLog } from "@/lib/types";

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
      <header className="flex items-center justify-between">
        <div className="flex flex-col gap-[6px]">
          <h1 className="text-[30px] font-normal leading-tight text-[#f4f7fb]">
            Super Admin Dashboard
          </h1>
          <p className="text-[14px] font-normal text-[#91a0b7]">
            Cross-organization performance • Updated 8 minutes ago
          </p>
        </div>
      </header>

      <section className="grid grid-cols-1 gap-[14px] sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total revenue"
          value={formatRevenueCompact(totalRevenueCents)}
          detail="↑ 12.4% this month"
          icon="dollar-sign"
        />
        <KpiCard
          label="Total customers"
          value={totalCustomers.toLocaleString("en-US")}
          detail="↑ 28 net new"
          icon="users"
        />
        <KpiCard
          label="Closed deals"
          value={totalClosedDeals.toLocaleString("en-US")}
          detail="↑ 9.8% conversion"
          icon="check-circle"
        />
        <KpiCard
          label="Organizations"
          value={`${activeOrgsCount} active`}
          detail="All systems healthy"
          icon="building-amber"
        />
      </section>

      <section className="grid grid-cols-1 gap-[16px] xl:grid-cols-[570px_1fr]">
        <div className="flex flex-col gap-[16px] rounded-[14px] border border-[#253650] bg-[#0e1a2d] p-[20px]">
          <h2 className="text-[16px] font-bold text-[#f4f7fb]">Revenue by organization</h2>
          <div className="flex flex-col gap-[18px] py-[10px]">
            {sortedByRevenue.map((org) => {
              const pct = Math.max(8, Math.round((org.revenue_cents / maxRevenue) * 90));
              return (
                <div key={org.id} className="flex items-center gap-[12px]">
                  <span className="w-[130px] shrink-0 truncate text-[11px] font-normal text-[#91a0b7] sm:w-[150px]">
                    {org.name}
                  </span>
                  <div className="h-[9px] flex-1 overflow-hidden rounded-full bg-[#182940]">
                    <div
                      className="h-[9px] rounded-full transition-all"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: org.accent_color || "#f5a524",
                      }}
                    />
                  </div>
                  <span className="w-[64px] shrink-0 text-right text-[11px] font-bold text-[#f4f7fb]">
                    {formatRevenueCompact(org.revenue_cents)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-[16px] rounded-[14px] border border-[#253650] bg-[#0e1a2d] p-[20px]">
          <h2 className="text-[16px] font-bold text-[#f4f7fb]">Recent activity</h2>
          <div className="flex flex-col gap-[14px]">
            {activityLogs.map((log) => (
              <div key={log.id} className="flex items-center gap-[10px]">
                <span
                  className="size-[8px] shrink-0 rounded-full"
                  style={{ backgroundColor: log.indicator_color || "#60a5fa" }}
                />
                <p className="min-w-0 flex-1 text-[11px] font-normal text-[#91a0b7]">
                  {log.message}
                </p>
                <span className="shrink-0 text-[10px] font-normal text-[#607089]">
                  {log.time_label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-[14px] md:grid-cols-2 xl:grid-cols-3">
        {organizations.map((org) => (
          <div
            key={org.id}
            className="flex flex-col gap-[15px] rounded-[14px] border border-[#253650] bg-[#0e1a2d] p-[18px]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-[4px]">
                <h3 className="text-[15px] font-bold text-[#f4f7fb]">{org.name}</h3>
                <p className="text-[10px] font-normal text-[#91a0b7]">{org.tagline}</p>
              </div>
              <span
                className={`rounded-full px-[9px] py-[5px] text-[10px] font-bold uppercase ${
                  org.status === "ACTIVE"
                    ? "bg-[#12382d] text-[#32d583]"
                    : "bg-[#182940] text-[#91a0b7]"
                }`}
              >
                {org.status}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-[8px]">
              <div className="flex flex-col gap-[4px]">
                <span className="text-[9px] font-normal uppercase text-[#607089]">Revenue</span>
                <span className="text-[14px] font-bold text-[#f4f7fb]">
                  {formatRevenueCompact(org.revenue_cents)}
                </span>
              </div>
              <div className="flex flex-col gap-[4px]">
                <span className="text-[9px] font-normal uppercase text-[#607089]">Customers</span>
                <span className="text-[14px] font-bold text-[#f4f7fb]">
                  {org.customers_count}
                </span>
              </div>
              <div className="flex flex-col gap-[4px]">
                <span className="text-[9px] font-normal uppercase text-[#607089]">Closed</span>
                <span className="text-[14px] font-bold text-[#f4f7fb]">
                  {org.closed_deals_count}
                </span>
              </div>
            </div>

            <div>
              <Link
                href={`/orgs/${org.slug}`}
                className="inline-flex items-center rounded-[10px] border border-[#253650] bg-[#132238] px-[16px] py-[10px] text-[12px] font-bold text-[#f4f7fb] transition-colors hover:border-[#f5a524]"
              >
                View Dashboard
              </Link>
            </div>
          </div>
        ))}
      </section>
    </>
  );
}
