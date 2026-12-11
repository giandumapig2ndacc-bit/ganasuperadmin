import type { ToyotaLiveResult, ToyotaMonthlyPoint } from "@/lib/toyota-metrics";
import type { Organization, Product } from "@/lib/types";

export type DashboardPeriod = "6m" | "12m" | "all";

export interface TopItemStat {
  id: string;
  name: string;
  category: string;
  orgName: string;
  unitsLabel: string;
  unitsNumeric: number;
  revenuePhp: number;
  isCatalogOnly?: boolean;
  pctOfTop: number;
  color: string;
}

export interface CategoryStat {
  category: string;
  unitsLabel: string;
  revenuePhp: number;
  pctOfTop: number;
  color: string;
}

export interface OrgContributionSlice {
  id: string;
  slug: string;
  name: string;
  revenueCents: number;
  pct: number;
  color: string;
}

export interface CentralDashboardData {
  mergedOrganizations: Organization[];
  scopedOrganizations: Organization[];
  selectedOrg: Organization | null;
  groupRevenueCents: number;
  exactRevenuePhp: number;
  closedDeals: number;
  customers: number;
  avgDealCents: number;
  toyotaCloseRatePct: number | null;
  monthlySeries: ToyotaMonthlyPoint[];
  periodRevenuePhp: number;
  orgContribution: OrgContributionSlice[];
  topItems: TopItemStat[];
  categoryMix: CategoryStat[];
  highlights: {
    leadingOrg: OrgContributionSlice | null;
    leadingCategory: CategoryStat | null;
    bestSellingItem: TopItemStat | null;
  };
}

const CHART_PALETTE = ["#f5a524", "#32d583", "#60a5fa", "#f97316", "#a78bfa", "#2dd4bf"];

export function parsePricePhp(label: string): number {
  const match = /[\d,]+(?:\.\d+)?/.exec(label);
  if (!match) return 0;
  const parsed = Number(match[0].replaceAll(",", ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function computeCentralDashboardData(input: {
  organizations: Organization[];
  localProducts: Product[];
  toyotaLive: ToyotaLiveResult | null;
  selectedOrgSlug: string;
  period: DashboardPeriod;
}): CentralDashboardData {
  const { organizations, localProducts, toyotaLive, selectedOrgSlug, period } = input;
  const snap = toyotaLive?.connected ? toyotaLive.snapshot : null;

  const mergedOrganizations = organizations.map((org) => {
    if (org.slug !== "toyota-dealership" || !snap) return org;
    return {
      ...org,
      revenue_cents: snap.revenueCents,
      customers_count: snap.customersCount,
      closed_deals_count: snap.closedDealsCount,
    };
  });

  const selectedOrg =
    selectedOrgSlug === "ALL"
      ? null
      : mergedOrganizations.find((o) => o.slug === selectedOrgSlug) ?? null;

  const scopedOrganizations = selectedOrg ? [selectedOrg] : mergedOrganizations;

  const groupRevenueCents = scopedOrganizations.reduce((sum, o) => sum + o.revenue_cents, 0);
  const exactRevenuePhp = Math.round(groupRevenueCents / 100);
  const closedDeals = scopedOrganizations.reduce((sum, o) => sum + o.closed_deals_count, 0);
  const customers = scopedOrganizations.reduce((sum, o) => sum + o.customers_count, 0);
  const avgDealCents = closedDeals > 0 ? Math.round(groupRevenueCents / closedDeals) : 0;

  const includesToyota = !selectedOrg || selectedOrg.slug === "toyota-dealership";
  const toyotaCloseRatePct = includesToyota && snap ? snap.closeRatePct : null;

  // Monthly revenue over time comes from real dated Toyota completed sales.
  const rawMonthly = includesToyota && snap ? snap.monthlyRevenue : [];
  const sliceCount = period === "6m" ? 6 : period === "12m" ? 12 : rawMonthly.length;
  const monthlySeries = sliceCount > 0 ? rawMonthly.slice(-sliceCount) : [];
  const periodRevenuePhp = monthlySeries.reduce((sum, m) => sum + m.revenue, 0);

  // Organization contribution donut always compares across all active orgs.
  const totalAllRevenueCents = Math.max(
    1,
    mergedOrganizations.reduce((sum, o) => sum + o.revenue_cents, 0)
  );
  const orgContribution: OrgContributionSlice[] = [...mergedOrganizations]
    .sort((a, b) => b.revenue_cents - a.revenue_cents)
    .map((org, idx) => ({
      id: org.id,
      slug: org.slug,
      name: org.name,
      revenueCents: org.revenue_cents,
      pct: Math.round((org.revenue_cents / totalAllRevenueCents) * 1000) / 10,
      color: org.accent_color || CHART_PALETTE[idx % CHART_PALETTE.length],
    }));

  // Top-selling items: live Toyota sales ranked first, plus scoped local catalog items when relevant.
  const orgById = new Map(mergedOrganizations.map((o) => [o.id, o]));
  const scopedIds = new Set(scopedOrganizations.map((o) => o.id));

  const rawItems: Omit<TopItemStat, "pctOfTop" | "color">[] = [];
  if (includesToyota && snap) {
    for (const prod of snap.topProducts) {
      rawItems.push({
        id: `live-${prod.name}`,
        name: prod.name,
        category: prod.category,
        orgName: prod.orgName,
        unitsLabel: `${prod.units} ${prod.units === 1 ? "unit" : "units"}`,
        unitsNumeric: prod.units,
        revenuePhp: prod.revenue,
      });
    }
  }

  for (const prod of localProducts) {
    if (!scopedIds.has(prod.organization_id)) continue;
    const ownerOrg = orgById.get(prod.organization_id);
    if (snap && ownerOrg?.slug === "toyota-dealership") continue;
    rawItems.push({
      id: prod.id,
      name: prod.name,
      category: prod.category,
      orgName: ownerOrg?.name ?? prod.organizations?.name ?? "Organization",
      unitsLabel: prod.availability,
      unitsNumeric: 1,
      revenuePhp: parsePricePhp(prod.unit_price_label),
      isCatalogOnly: true,
    });
  }

  rawItems.sort((a, b) => b.revenuePhp - a.revenuePhp || b.unitsNumeric - a.unitsNumeric);
  const topSix = rawItems.slice(0, 6);
  const maxItemRev = Math.max(1, ...topSix.map((i) => i.revenuePhp));
  const topItems: TopItemStat[] = topSix.map((item, idx) => ({
    ...item,
    pctOfTop: Math.max(10, Math.round((item.revenuePhp / maxItemRev) * 100)),
    color: CHART_PALETTE[idx % CHART_PALETTE.length],
  }));

  // Category mix across live Toyota categories + scoped non-Toyota catalog categories.
  const catAgg = new Map<string, { units: number; revenuePhp: number }>();
  if (includesToyota && snap) {
    for (const c of snap.categoryMix) {
      const curr = catAgg.get(c.category) ?? { units: 0, revenuePhp: 0 };
      curr.units += c.units;
      curr.revenuePhp += c.revenue;
      catAgg.set(c.category, curr);
    }
  }
  for (const prod of localProducts) {
    if (!scopedIds.has(prod.organization_id)) continue;
    const ownerOrg = orgById.get(prod.organization_id);
    if (snap && ownerOrg?.slug === "toyota-dealership") continue;
    const curr = catAgg.get(prod.category) ?? { units: 0, revenuePhp: 0 };
    curr.units += 1;
    curr.revenuePhp += parsePricePhp(prod.unit_price_label);
    catAgg.set(prod.category, curr);
  }

  const sortedCats = Array.from(catAgg.entries())
    .map(([category, stats]) => ({ category, ...stats }))
    .sort((a, b) => b.revenuePhp - a.revenuePhp || b.units - a.units)
    .slice(0, 6);
  const maxCatRev = Math.max(1, ...sortedCats.map((c) => c.revenuePhp));
  const categoryMix: CategoryStat[] = sortedCats.map((c, idx) => ({
    category: c.category,
    unitsLabel: `${c.units} ${c.units === 1 ? "item" : "items"}`,
    revenuePhp: c.revenuePhp,
    pctOfTop: Math.max(10, Math.round((c.revenuePhp / maxCatRev) * 100)),
    color: CHART_PALETTE[idx % CHART_PALETTE.length],
  }));

  return {
    mergedOrganizations,
    scopedOrganizations,
    selectedOrg,
    groupRevenueCents,
    exactRevenuePhp,
    closedDeals,
    customers,
    avgDealCents,
    toyotaCloseRatePct,
    monthlySeries,
    periodRevenuePhp,
    orgContribution,
    topItems,
    categoryMix,
    highlights: {
      leadingOrg: orgContribution[0] ?? null,
      leadingCategory: categoryMix[0] ?? null,
      bestSellingItem: topItems[0] ?? null,
    },
  };
}
