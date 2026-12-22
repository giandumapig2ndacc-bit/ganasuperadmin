"use client";

import { useMemo, useState } from "react";
import { OrgContributionDonut, RevenueOverTimeChart } from "@/components/CentralCharts";
import { KpiCard } from "@/components/KpiCard";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
import {
  LiveSyncBadge,
  useFoodLive,
  useHardwareLive,
  useToyotaLive,
} from "@/components/ui/LiveSyncBadge";
import { PillButton } from "@/components/ui/PillButton";
import { useWorkspaceRealtime } from "@/components/ui/useWorkspaceRealtime";
import {
  computeCentralDashboardData,
  type DashboardPeriod,
} from "@/lib/dashboard-analytics";
import type { ToyotaLiveResult } from "@/lib/toyota-metrics";
import {
  formatPhp,
  formatRevenueCompact,
  type ActivityLog,
  type Organization,
  type Product,
} from "@/lib/types";

interface DashboardLiveClientProps {
  adminFirstName: string;
  toyotaOrgId: string | null;
  hardwareOrgId: string | null;
  foodOrgId: string | null;
  organizations: Organization[];
  localProducts: Product[];
  activityLogs: ActivityLog[];
  initialToyotaLive: ToyotaLiveResult;
  initialHardwareLive: ToyotaLiveResult;
  initialFoodLive: ToyotaLiveResult;
}

export function DashboardLiveClient({
  adminFirstName,
  toyotaOrgId,
  hardwareOrgId,
  foodOrgId,
  organizations,
  localProducts,
  activityLogs,
  initialToyotaLive,
  initialHardwareLive,
  initialFoodLive,
}: DashboardLiveClientProps) {
  const {
    live: toyotaLive,
    streamStatus: toyotaStatus,
    refreshing: refreshingToyota,
    refresh: refreshToyota,
  } = useToyotaLive(initialToyotaLive, true);
  const {
    live: hardwareLive,
    streamStatus: hardwareStatus,
    refreshing: refreshingHardware,
    refresh: refreshHardware,
  } = useHardwareLive(initialHardwareLive, true);
  const {
    live: foodLive,
    streamStatus: foodStatus,
    refreshing: refreshingFood,
    refresh: refreshFood,
  } = useFoodLive(initialFoodLive, true);
  useWorkspaceRealtime(["organizations", "products", "activity_logs"]);
  const [selectedOrgSlug, setSelectedOrgSlug] = useState<string>("ALL");
  const [period, setPeriod] = useState<DashboardPeriod>("12m");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const dashboard = useMemo(
    () =>
      computeCentralDashboardData({
        organizations,
        localProducts,
        toyotaLive,
        hardwareLive,
        foodLive,
        selectedOrgSlug,
        period,
      }),
    [organizations, localProducts, toyotaLive, hardwareLive, foodLive, selectedOrgSlug, period]
  );

  const mergedActivityLogs = useMemo(() => {
    const toyotaSnap = toyotaLive?.connected ? toyotaLive.snapshot : null;
    const hardwareSnap = hardwareLive?.connected ? hardwareLive.snapshot : null;
    const foodSnap = foodLive?.connected ? foodLive.snapshot : null;
    const hideOrgIds = new Set<string>([
      ...(toyotaSnap && toyotaOrgId ? [toyotaOrgId] : []),
      ...(hardwareSnap && hardwareOrgId ? [hardwareOrgId] : []),
      ...(foodSnap && foodOrgId ? [foodOrgId] : []),
    ]);
    const scopedOrgId = dashboard.selectedOrg?.id ?? null;
    const baseLogs = activityLogs.filter((log) => {
      if (log.organization_id && hideOrgIds.has(log.organization_id)) return false;
      if (scopedOrgId && log.organization_id !== scopedOrgId) return false;
      return true;
    });
    const scopedSlugs = new Set(dashboard.scopedOrganizations.map((o) => o.slug));
    const includeToyotaLogs = scopedSlugs.has("toyota-dealership");
    const includeHardwareLogs = scopedSlugs.has("hardware-services");
    const includeFoodLogs = scopedSlugs.has("the-hungry-moon");
    const liveFeedLogs = [
      ...(includeToyotaLogs ? toyotaSnap?.activities ?? [] : []),
      ...(includeHardwareLogs ? hardwareSnap?.activities ?? [] : []),
      ...(includeFoodLogs ? foodSnap?.activities ?? [] : []),
    ];
    return [...liveFeedLogs, ...baseLogs]
      .sort((a, b) => (Date.parse(b.created_at ?? "") || 0) - (Date.parse(a.created_at ?? "") || 0))
      .slice(0, 4);
  }, [
    activityLogs,
    toyotaLive,
    hardwareLive,
    foodLive,
    toyotaOrgId,
    hardwareOrgId,
    foodOrgId,
    dashboard.scopedOrganizations,
    dashboard.selectedOrg,
  ]);

  const activeScopedSlugs = new Set(dashboard.scopedOrganizations.map((o) => o.slug));
  const toyotaConnected = Boolean(toyotaLive?.connected) && activeScopedSlugs.has("toyota-dealership");
  const hardwareConnected =
    Boolean(hardwareLive?.connected) && activeScopedSlugs.has("hardware-services");
  const foodConnected = Boolean(foodLive?.connected) && activeScopedSlugs.has("the-hungry-moon");
  const activeFeedNames = [
    ...(foodConnected ? ["Hungry Moon"] : []),
    ...(hardwareConnected ? ["Iron Stock"] : []),
    ...(toyotaConnected ? ["Toyota"] : []),
  ];
  const liveSubtitle =
    activeFeedNames.length > 0
      ? `Cross-organization performance • ${activeFeedNames.join(", ")} live`
      : "Cross-organization performance";

  const isToyotaScoped = selectedOrgSlug === "toyota-dealership";
  const closeRateDetail =
    selectedOrgSlug === "the-hungry-moon" && dashboard.foodCloseRatePct !== null
      ? `${dashboard.foodCloseRatePct}% order completion`
      : selectedOrgSlug === "hardware-services" && dashboard.hardwareCloseRatePct !== null
      ? `${dashboard.hardwareCloseRatePct}% Iron Stock close rate`
      : isToyotaScoped && dashboard.toyotaCloseRatePct !== null
      ? `${dashboard.toyotaCloseRatePct}% Toyota close rate`
      : activeFeedNames.length > 0
      ? `Across ${activeFeedNames.length} live ${activeFeedNames.length === 1 ? "business" : "businesses"}`
      : "Completed orders";

  const pipelineValueLabel =
    dashboard.activePipelinePhp >= 1_000_000
      ? formatRevenueCompact(Math.round(dashboard.activePipelinePhp * 100))
      : formatPhp(dashboard.activePipelinePhp);

  const activeItem =
    dashboard.topItems.find((i) => i.id === selectedItemId) ?? dashboard.topItems[0] ?? null;
  const activeCat =
    dashboard.categoryMix.find((c) => c.category === selectedCategory) ?? null;

  function handleOrgChange(nextSlug: string) {
    setSelectedOrgSlug(nextSlug);
    setSelectedItemId(null);
    setSelectedCategory(null);
  }

  return (
    <>
      {/* Executive Topbar Strip & Greeting */}
      <header className="animate-reveal flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
          <span className="w-fit rounded-full bg-[#2e200f] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f5a524] ring-1 ring-[#f5a524]/25">
            Executive overview
          </span>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
            <div className="relative flex w-full items-center sm:w-auto">
              <select
                id="dashboard-org-scope"
                name="organization"
                autoComplete="off"
                aria-label="Filter dashboard by organization"
                value={selectedOrgSlug}
                onChange={(e) => handleOrgChange(e.target.value)}
                className="h-[34px] w-full cursor-pointer appearance-none rounded-full bg-[#0a1322] pl-3.5 pr-9 text-[12px] font-medium text-[#f4f7fb] ring-1 ring-white/[0.1] transition-colors hover:ring-[#f5a524]/40 focus:ring-[#f5a524]/60 focus:outline-none sm:w-auto"
              >
                <option value="ALL">All organizations</option>
                {dashboard.mergedOrganizations.map((org) => (
                  <option key={org.id} value={org.slug}>
                    {org.name}
                  </option>
                ))}
              </select>
              <img
                src="/icons/chevron-down.svg"
                alt=""
                width={11}
                height={11}
                className="pointer-events-none absolute right-3.5"
              />
            </div>

            {selectedOrgSlug === "toyota-dealership" ? (
              <LiveSyncBadge
                live={toyotaLive}
                streamStatus={toyotaStatus}
                refreshing={refreshingToyota}
                onRefresh={refreshToyota}
                feedName="Toyota"
                adminLabel="Open Toyota Admin"
              />
            ) : selectedOrgSlug === "hardware-services" ? (
              <LiveSyncBadge
                live={hardwareLive}
                streamStatus={hardwareStatus}
                refreshing={refreshingHardware}
                onRefresh={refreshHardware}
                feedName="Iron Stock"
                adminLabel="Open Iron Stock Admin"
              />
            ) : selectedOrgSlug === "the-hungry-moon" ? (
              <LiveSyncBadge
                live={foodLive}
                streamStatus={foodStatus}
                refreshing={refreshingFood}
                onRefresh={refreshFood}
                feedName="Hungry Moon"
                adminLabel="Open Hungry Moon Admin"
              />
            ) : (
              <>
                <LiveSyncBadge
                  live={foodLive}
                  streamStatus={foodStatus}
                  refreshing={refreshingFood}
                  onRefresh={refreshFood}
                  feedName="Hungry Moon"
                  showRefresh={false}
                  showAdminLink={false}
                />
                <LiveSyncBadge
                  live={hardwareLive}
                  streamStatus={hardwareStatus}
                  refreshing={refreshingHardware}
                  onRefresh={refreshHardware}
                  feedName="Iron Stock"
                  showRefresh={false}
                  showAdminLink={false}
                />
                <LiveSyncBadge
                  live={toyotaLive}
                  streamStatus={toyotaStatus}
                  refreshing={refreshingToyota}
                  onRefresh={refreshToyota}
                  feedName="Toyota"
                  showRefresh={false}
                  showAdminLink={false}
                />
                <button
                  type="button"
                  onClick={() => {
                    void Promise.all([refreshToyota(), refreshHardware(), refreshFood()]);
                  }}
                  disabled={refreshingToyota || refreshingHardware || refreshingFood}
                  className="min-h-[34px] cursor-pointer whitespace-nowrap rounded-full bg-white/[0.05] px-3.5 py-1.5 text-[11px] font-semibold text-[#f4f7fb] ring-1 ring-white/[0.1] transition-all duration-300 hover:bg-white/[0.09] hover:ring-[#f5a524]/40 disabled:opacity-60"
                >
                  {refreshingToyota || refreshingHardware || refreshingFood ? "Syncing..." : "Refresh all"}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <h1 className="text-[26px] font-semibold tracking-[-0.03em] text-[#f4f7fb] sm:text-[32px]">
            Welcome, {adminFirstName}.
          </h1>
          <p className="text-[13.5px] font-normal text-[#91a0b7] sm:text-[14px]">
            {dashboard.selectedOrg
              ? `Scoped performance for ${dashboard.selectedOrg.name}`
              : liveSubtitle}
          </p>
        </div>
      </header>

      {/* Row 1: 4 Executive KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          featured
          delayMs={50}
          label={dashboard.selectedOrg ? `${dashboard.selectedOrg.name} revenue` : "Group revenue"}
          value={formatRevenueCompact(dashboard.groupRevenueCents)}
          detail={`${formatPhp(dashboard.exactRevenuePhp)} total`}
          icon="peso-sign"
        />
        <KpiCard
          delayMs={100}
          label={isToyotaScoped ? "Closed sales" : "Completed orders"}
          value={dashboard.closedDeals.toLocaleString("en-US")}
          detail={closeRateDetail}
          icon="check-circle"
        />
        <KpiCard
          delayMs={150}
          label="Tracked customers"
          value={dashboard.customers.toLocaleString("en-US")}
          detail={
            dashboard.selectedOrg ? dashboard.selectedOrg.tagline : "CRM & buyer accounts"
          }
          icon="users"
        />
        {dashboard.selectedOrg ? (
          <KpiCard
            delayMs={200}
            label={isToyotaScoped ? "Average deal value" : "Average order value"}
            value={formatPhp(Math.round(dashboard.avgDealCents / 100))}
            detail={isToyotaScoped ? "Per closed sale" : "Per completed order"}
            icon="gauge"
          />
        ) : (
          <KpiCard
            delayMs={200}
            label="Active pipeline"
            value={pipelineValueLabel}
            detail={`${dashboard.activePipelineCount.toLocaleString("en-US")} open orders & deals`}
            icon="gauge"
          />
        )}
      </section>

      {/* Row 2: Revenue Over Time + Organization Contribution Donut */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <DoubleBezel
          style={{ animationDelay: "230ms" }}
          className="animate-reveal min-w-0 lg:col-span-7 xl:col-span-8"
          innerClassName="flex flex-col justify-between gap-4 p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#32d583]">
                Sales performance
              </p>
              <h2 className="mt-1 text-[17px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
                Revenue over time
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex items-center">
                <select
                  id="dashboard-chart-period"
                  name="period"
                  autoComplete="off"
                  aria-label="Chart time period"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value as DashboardPeriod)}
                  className="h-[32px] cursor-pointer appearance-none rounded-full bg-[#060c18] pl-3 pr-8 text-[11.5px] font-medium text-[#f4f7fb] ring-1 ring-white/[0.1] focus:ring-[#f5a524]/60 focus:outline-none"
                >
                  <option value="6m">Last 6 months</option>
                  <option value="12m">Last 12 months</option>
                  <option value="all">All available</option>
                </select>
                <img
                  src="/icons/chevron-down.svg"
                  alt=""
                  width={10}
                  height={10}
                  className="pointer-events-none absolute right-3"
                />
              </div>

              {dashboard.selectedOrg && (
                <button
                  type="button"
                  onClick={() => handleOrgChange("ALL")}
                  className="cursor-pointer rounded-full bg-white/[0.04] px-3 py-1.5 text-[11px] font-medium text-[#f5a524] ring-1 ring-[#f5a524]/30 hover:bg-white/[0.08]"
                >
                  Reset scope
                </button>
              )}
            </div>
          </div>

          {dashboard.monthlySeries.length > 0 && (
            <div className="flex flex-wrap items-baseline gap-2.5">
              <span className="font-mono text-[22px] font-semibold tabular-nums text-[#f4f7fb]">
                {formatRevenueCompact(Math.round(dashboard.periodRevenuePhp * 100))}
              </span>
              <span className="text-[12px] text-[#91a0b7]">
                across {dashboard.monthlySeries.length} live{" "}
                {dashboard.monthlySeries.length === 1 ? "month" : "months"}
              </span>
            </div>
          )}

          <RevenueOverTimeChart
            series={dashboard.monthlySeries}
            scopedOrgName={dashboard.selectedOrg?.name ?? null}
            unitWord={isToyotaScoped ? "sale" : "order"}
          />
        </DoubleBezel>

        <DoubleBezel
          style={{ animationDelay: "270ms" }}
          className="animate-reveal min-w-0 lg:col-span-5 xl:col-span-4"
          innerClassName="flex flex-col justify-between gap-4 p-5 sm:p-6"
        >
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#32d583]">
              Contribution
            </p>
            <h2 className="mt-1 text-[17px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
              Revenue by organization
            </h2>
            <p className="mt-0.5 text-[11.5px] text-[#91a0b7]">
              Select a segment or org to filter dashboard
            </p>
          </div>

          <OrgContributionDonut
            slices={dashboard.orgContribution}
            totalRevenueCents={dashboard.mergedOrganizations.reduce(
              (sum, o) => sum + o.revenue_cents,
              0
            )}
            selectedSlug={selectedOrgSlug}
            onSelectSlug={handleOrgChange}
          />
        </DoubleBezel>
      </section>

      {/* Row 3: Craft-Style 3-Column Analytics & Quick Insights */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {/* Top-selling items */}
        <DoubleBezel
          style={{ animationDelay: "300ms" }}
          className="animate-reveal min-w-0"
          innerClassName="flex flex-col justify-between gap-4 p-5 sm:p-6"
        >
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#32d583]">
              Product performance
            </p>
            <h2 className="mt-1 text-[16px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
              Top-selling items
            </h2>
            <p className="mt-0.5 text-[11.5px] text-[#91a0b7]">
              Select any bar to inspect item sales
            </p>
          </div>

          <div className="flex flex-col gap-3">
            {dashboard.topItems.map((item, idx) => {
              const selected = activeItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedItemId(item.id)}
                  className={`flex w-full cursor-pointer flex-col gap-1.5 rounded-[12px] p-2 text-left transition-colors ${
                    selected ? "bg-white/[0.04] ring-1 ring-[#f5a524]/35" : "hover:bg-white/[0.025]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="truncate font-medium text-[#f4f7fb]">
                      <span className="mr-2 font-mono text-[10.5px] text-[#607089]">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      {item.name}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] font-semibold text-[#91a0b7]">
                      {item.unitsLabel}
                    </span>
                  </div>
                  <div className="h-[6px] w-full overflow-hidden rounded-full bg-[#132138]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${item.pctOfTop}%`, backgroundColor: item.color }}
                    />
                  </div>
                </button>
              );
            })}
            {dashboard.topItems.length === 0 && (
              <p className="py-6 text-center text-[12px] text-[#607089]">
                {selectedOrgSlug === "the-hungry-moon"
                  ? "Item-level dish sales appear once live orders sync to hm_orders."
                  : "No items recorded for this filter."}
              </p>
            )}
          </div>

          {activeItem && (
            <div className="rounded-[12px] bg-[#060c18] p-3 ring-1 ring-white/[0.06]">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#607089]">
                Selected item • {activeItem.orgName}
              </p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="truncate text-[12.5px] font-semibold text-[#f4f7fb]">
                  {activeItem.name}
                </span>
                <span className="shrink-0 font-mono text-[12px] font-semibold text-[#f5a524]">
                  {formatPhp(activeItem.revenuePhp)}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-[#91a0b7]">
                Category: {activeItem.category} • {activeItem.unitsLabel}
                {activeItem.isCatalogOnly ? " • Catalog unit price" : ""}
              </p>
            </div>
          )}
        </DoubleBezel>

        {/* Category Mix */}
        <DoubleBezel
          style={{ animationDelay: "330ms" }}
          className="animate-reveal min-w-0"
          innerClassName="flex flex-col justify-between gap-4 p-5 sm:p-6"
        >
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#32d583]">
              Category mix
            </p>
            <h2 className="mt-1 text-[16px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
              Revenue by category
            </h2>
            <p className="mt-0.5 text-[11.5px] text-[#91a0b7]">
              Select a category to inspect share
            </p>
          </div>

          <div className="flex flex-col gap-3">
            {dashboard.categoryMix.map((cat) => {
              const selected = activeCat?.category === cat.category;
              return (
                <button
                  key={cat.category}
                  type="button"
                  onClick={() =>
                    setSelectedCategory(selected ? null : cat.category)
                  }
                  className={`flex w-full cursor-pointer flex-col gap-1.5 rounded-[12px] p-2 text-left transition-colors ${
                    selected ? "bg-white/[0.04] ring-1 ring-[#f5a524]/35" : "hover:bg-white/[0.025]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="truncate font-medium text-[#f4f7fb]">{cat.category}</span>
                    <span className="shrink-0 font-mono text-[11.5px] font-semibold tabular-nums text-[#f4f7fb]">
                      {formatRevenueCompact(Math.round(cat.revenuePhp * 100))}
                    </span>
                  </div>
                  <div className="h-[6px] w-full overflow-hidden rounded-full bg-[#132138]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${cat.pctOfTop}%`, backgroundColor: cat.color }}
                    />
                  </div>
                  <span className="font-mono text-[10px] text-[#607089]">{cat.unitsLabel}</span>
                </button>
              );
            })}
            {dashboard.categoryMix.length === 0 && (
              <p className="py-6 text-center text-[12px] text-[#607089]">
                No category breakdown available.
              </p>
            )}
          </div>

          <div className="rounded-[12px] bg-[#060c18] px-3 py-2.5 text-[11.5px] text-[#91a0b7] ring-1 ring-white/[0.06]">
            {activeCat ? (
              <span>
                <strong className="text-[#f4f7fb]">{activeCat.category}:</strong>{" "}
                {formatPhp(activeCat.revenuePhp)}
                {activeCat.unitsCount > 0 ? ` across ${activeCat.unitsLabel}` : ""}
              </span>
            ) : (
              <span>Click a category above for exact peso totals</span>
            )}
          </div>
        </DoubleBezel>

        {/* Quick Insights + Live Activity */}
        <DoubleBezel
          style={{ animationDelay: "360ms" }}
          className="animate-reveal min-w-0 md:col-span-2 xl:col-span-1"
          innerClassName="grid grid-cols-1 gap-5 p-5 sm:p-6 md:grid-cols-2 xl:grid-cols-1 xl:justify-between xl:gap-4"
        >
          <div className="flex flex-col gap-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#32d583]">
                Quick insights
              </p>
              <h2 className="mt-1 text-[16px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
                Performance highlights
              </h2>
            </div>

            <div className="flex flex-col gap-2">
              {dashboard.highlights.leadingOrg && (
                <div className="rounded-[12px] bg-[#060c18] px-3.5 py-2.5 ring-1 ring-white/[0.05]">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-[#607089]">
                    Leading organization
                  </p>
                  <p className="mt-0.5 text-[13px] font-semibold text-[#f4f7fb]">
                    {dashboard.highlights.leadingOrg.name}
                  </p>
                  <p className="font-mono text-[11px] text-[#f5a524]">
                    {formatRevenueCompact(dashboard.highlights.leadingOrg.revenueCents)} (
                    {dashboard.highlights.leadingOrg.pct.toFixed(1)}%)
                  </p>
                </div>
              )}

              {dashboard.highlights.leadingCategory && (
                <div className="rounded-[12px] bg-[#060c18] px-3.5 py-2.5 ring-1 ring-white/[0.05]">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-[#607089]">
                    Leading category
                  </p>
                  <p className="mt-0.5 text-[13px] font-semibold text-[#f4f7fb]">
                    {dashboard.highlights.leadingCategory.category}
                  </p>
                  <p className="font-mono text-[11px] text-[#32d583]">
                    {formatPhp(dashboard.highlights.leadingCategory.revenuePhp)}
                  </p>
                </div>
              )}

              {dashboard.highlights.bestSellingItem && (
                <div className="rounded-[12px] bg-[#060c18] px-3.5 py-2.5 ring-1 ring-white/[0.05]">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-[#607089]">
                    Top-performing item
                  </p>
                  <p className="mt-0.5 truncate text-[13px] font-semibold text-[#f4f7fb]">
                    {dashboard.highlights.bestSellingItem.name}
                  </p>
                  <p className="font-mono text-[11px] text-[#91a0b7]">
                    {dashboard.highlights.bestSellingItem.unitsLabel} •{" "}
                    {formatPhp(dashboard.highlights.bestSellingItem.revenuePhp)}
                    {dashboard.highlights.bestSellingItem.isCatalogOnly ? " (catalog)" : ""}
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-white/[0.06] pt-4 md:border-t-0 md:border-l md:pl-5 md:pt-0 xl:border-l-0 xl:border-t xl:pl-0 xl:pt-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#91a0b7]">
                Recent activity
              </span>
              <span className="size-2 rounded-full bg-[#32d583]" />
            </div>
            <div className="flex flex-col gap-2">
              {mergedActivityLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center gap-2.5 rounded-[10px] bg-white/[0.02] px-2.5 py-2 ring-1 ring-white/[0.04]"
                >
                  <span
                    className="size-[6px] shrink-0 rounded-full"
                    style={{ backgroundColor: log.indicator_color || "#60a5fa" }}
                  />
                  <p className="min-w-0 flex-1 truncate text-[11px] text-[#91a0b7]">
                    {log.message}
                  </p>
                  <span className="shrink-0 font-mono text-[10px] text-[#607089]">
                    {log.time_label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </DoubleBezel>
      </section>

      {/* Row 4: Organization Quick-Jump Cards */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {dashboard.mergedOrganizations.map((org, idx) => {
          const isLiveCard =
            (org.slug === "toyota-dealership" && toyotaConnected) ||
            (org.slug === "hardware-services" && hardwareConnected) ||
            (org.slug === "the-hungry-moon" && foodConnected);
          const isScoped = selectedOrgSlug === org.slug;
          return (
            <DoubleBezel
              key={org.id}
              tone={isScoped ? "amber" : "default"}
              style={{ animationDelay: `${390 + idx * 55}ms` }}
              className="animate-reveal min-w-0 transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-0.5"
              innerClassName="flex min-w-0 flex-col justify-between gap-5 p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[16px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
                      {org.name}
                    </h3>
                    {isLiveCard && (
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
                    {org.customers_count.toLocaleString("en-US")}
                  </span>
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-[9px] font-medium uppercase tracking-[0.14em] text-[#607089]">
                    {org.slug === "toyota-dealership" ? "Sales" : "Orders"}
                  </span>
                  <span className="font-mono text-[13px] font-semibold tabular-nums text-[#f4f7fb]">
                    {org.closed_deals_count.toLocaleString("en-US")}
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
