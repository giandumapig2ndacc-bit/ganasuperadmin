import { getLiveFeedMeta } from "./routing.ts";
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
  unitsCount: number;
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
  activePipelinePhp: number;
  activePipelineCount: number;
  toyotaCloseRatePct: number | null;
  hardwareCloseRatePct: number | null;
  foodCloseRatePct: number | null;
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
  hardwareLive?: ToyotaLiveResult | null;
  foodLive?: ToyotaLiveResult | null;
  selectedOrgSlug: string;
  period: DashboardPeriod;
}): CentralDashboardData {
  const {
    organizations,
    localProducts,
    toyotaLive,
    hardwareLive = null,
    foodLive = null,
    selectedOrgSlug,
    period,
  } = input;
  const toyotaSnap = toyotaLive?.connected ? toyotaLive.snapshot : null;
  const hardwareSnap = hardwareLive?.connected ? hardwareLive.snapshot : null;
  const foodSnap = foodLive?.connected ? foodLive.snapshot : null;

  const mergedOrganizations = organizations.map((org) => {
    const liveSnap =
      org.slug === "toyota-dealership"
        ? toyotaSnap
        : org.slug === "hardware-services"
        ? hardwareSnap
        : org.slug === "the-hungry-moon"
        ? foodSnap
        : null;
    if (!liveSnap) {
      if (getLiveFeedMeta(org.slug)) {
        return { ...org, revenue_cents: 0, customers_count: 0, closed_deals_count: 0 };
      }
      return org;
    }
    return {
      ...org,
      revenue_cents: liveSnap.revenueCents,
      customers_count: liveSnap.customersCount,
      closed_deals_count: liveSnap.closedDealsCount,
    };
  });

  const activeOrganizations = mergedOrganizations.filter((o) => o.status === "ACTIVE");

  const selectedOrg =
    selectedOrgSlug === "ALL"
      ? null
      : mergedOrganizations.find((o) => o.slug === selectedOrgSlug) ?? null;

  const scopedOrganizations = selectedOrg ? [selectedOrg] : activeOrganizations;

  const groupRevenueCents = scopedOrganizations.reduce((sum, o) => sum + o.revenue_cents, 0);
  const exactRevenuePhp = Math.round(groupRevenueCents / 100);
  const closedDeals = scopedOrganizations.reduce((sum, o) => sum + o.closed_deals_count, 0);
  const customers = scopedOrganizations.reduce((sum, o) => sum + o.customers_count, 0);
  const avgDealCents = closedDeals > 0 ? Math.round(groupRevenueCents / closedDeals) : 0;

  const scopedSlugs = new Set(scopedOrganizations.map((o) => o.slug));
  const includesToyota = scopedSlugs.has("toyota-dealership");
  const includesHardware = scopedSlugs.has("hardware-services");
  const includesFood = scopedSlugs.has("the-hungry-moon");
  const toyotaCloseRatePct = includesToyota && toyotaSnap ? toyotaSnap.closeRatePct : null;
  const hardwareCloseRatePct = includesHardware && hardwareSnap ? hardwareSnap.closeRatePct : null;
  const foodCloseRatePct = includesFood && foodSnap ? foodSnap.closeRatePct : null;

  const activePipelinePhp =
    (includesToyota && toyotaSnap ? toyotaSnap.openPipelineAmount : 0) +
    (includesHardware && hardwareSnap ? hardwareSnap.openPipelineAmount : 0) +
    (includesFood && foodSnap ? foodSnap.openPipelineAmount : 0);
  const activePipelineCount =
    (includesToyota && toyotaSnap ? toyotaSnap.openPipelineCount : 0) +
    (includesHardware && hardwareSnap ? hardwareSnap.openPipelineCount : 0) +
    (includesFood && foodSnap ? foodSnap.openPipelineCount : 0);

  // Monthly revenue over time merges dated completed sales from connected live feeds.
  const monthlyMap = new Map<string, ToyotaMonthlyPoint>();
  const liveMonthSources = [
    ...(includesToyota && toyotaSnap ? toyotaSnap.monthlyRevenue : []),
    ...(includesHardware && hardwareSnap ? hardwareSnap.monthlyRevenue : []),
    ...(includesFood && foodSnap ? foodSnap.monthlyRevenue : []),
  ];
  for (const pt of liveMonthSources) {
    const existing = monthlyMap.get(pt.month);
    if (existing) {
      existing.revenue += pt.revenue;
      existing.deals += pt.deals;
    } else {
      monthlyMap.set(pt.month, { ...pt });
    }
  }
  const rawMonthly = Array.from(monthlyMap.values()).sort((a, b) =>
    a.month.localeCompare(b.month)
  );
  const sliceCount = period === "6m" ? 6 : period === "12m" ? 12 : rawMonthly.length;
  const monthlySeries = sliceCount > 0 ? rawMonthly.slice(-sliceCount) : [];
  const periodRevenuePhp = monthlySeries.reduce((sum, m) => sum + m.revenue, 0);

  // Organization contribution donut compares across all active orgs (plus selected org if inactive).
  const contributionOrgs =
    selectedOrg && selectedOrg.status !== "ACTIVE"
      ? [...activeOrganizations, selectedOrg]
      : activeOrganizations;
  const totalAllRevenueCents = Math.max(
    1,
    contributionOrgs.reduce((sum, o) => sum + o.revenue_cents, 0)
  );
  const orgContribution: OrgContributionSlice[] = [...contributionOrgs]
    .sort((a, b) => b.revenue_cents - a.revenue_cents)
    .map((org, idx) => ({
      id: org.id,
      slug: org.slug,
      name: org.name,
      revenueCents: org.revenue_cents,
      pct: Math.round((org.revenue_cents / totalAllRevenueCents) * 1000) / 10,
      color: org.accent_color || CHART_PALETTE[idx % CHART_PALETTE.length],
    }));

  // Top-selling items: live connected sales ranked first, plus scoped local catalog items.
  const orgById = new Map(mergedOrganizations.map((o) => [o.id, o]));
  const scopedIds = new Set(scopedOrganizations.map((o) => o.id));
  const skipLocalSlugs = new Set<string>([
    "toyota-dealership",
    "hardware-services",
    "the-hungry-moon",
    ...(foodSnap ? ["food-manufacturing"] : []),
  ]);

  const rawItems: Omit<TopItemStat, "pctOfTop" | "color">[] = [];
  const liveTopSources = [
    ...(includesToyota && toyotaSnap ? toyotaSnap.topProducts : []),
    ...(includesHardware && hardwareSnap ? hardwareSnap.topProducts : []),
    ...(includesFood && foodSnap ? foodSnap.topProducts : []),
  ];
  for (const prod of liveTopSources) {
    rawItems.push({
      id: `live-${prod.orgName}-${prod.name}`,
      name: prod.name,
      category: prod.category,
      orgName: prod.orgName,
      unitsLabel: `${prod.units} ${prod.units === 1 ? "unit" : "units"}`,
      unitsNumeric: prod.units,
      revenuePhp: prod.revenue,
    });
  }

  // When a live food business has mostly daily-rollup history (< 3 item-level orders), show its live menu catalog items too.
  if (includesFood && foodSnap && foodSnap.topProducts.length < 3 && foodSnap.products.length > 0) {
    const existingFoodNames = new Set(foodSnap.topProducts.map((p) => p.name.toLowerCase()));
    const menuCatalog = foodSnap.products
      .filter((p) => !existingFoodNames.has(p.name.toLowerCase()))
      .map((p) => ({ prod: p, price: parsePricePhp(p.unit_price_label) }))
      .filter((entry) => entry.price > 0)
      .sort((a, b) => b.price - a.price)
      .slice(0, 6);
    for (const { prod, price } of menuCatalog) {
      rawItems.push({
        id: prod.id,
        name: prod.name,
        category: prod.category,
        orgName: "The Hungry Moon",
        unitsLabel: prod.availability,
        unitsNumeric: 1,
        revenuePhp: price,
        isCatalogOnly: true,
      });
    }
  }

  for (const prod of localProducts) {
    if (!scopedIds.has(prod.organization_id)) continue;
    const ownerOrg = orgById.get(prod.organization_id);
    if (ownerOrg && skipLocalSlugs.has(ownerOrg.slug)) continue;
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

  // Category mix across live connected categories + scoped non-live local catalog categories.
  const catAgg = new Map<string, { units: number; revenuePhp: number }>();
  const liveCategorySources = [
    ...(includesToyota && toyotaSnap ? toyotaSnap.categoryMix : []),
    ...(includesHardware && hardwareSnap ? hardwareSnap.categoryMix : []),
    ...(includesFood && foodSnap ? foodSnap.categoryMix : []),
  ];
  for (const c of liveCategorySources) {
    const curr = catAgg.get(c.category) ?? { units: 0, revenuePhp: 0 };
    curr.units += c.units;
    curr.revenuePhp += c.revenue;
    catAgg.set(c.category, curr);
  }
  for (const prod of localProducts) {
    if (!scopedIds.has(prod.organization_id)) continue;
    const ownerOrg = orgById.get(prod.organization_id);
    if (ownerOrg && skipLocalSlugs.has(ownerOrg.slug)) continue;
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
    unitsCount: c.units,
    unitsLabel:
      c.units > 0
        ? `${c.units.toLocaleString("en-US")} ${c.units === 1 ? "item" : "items"}`
        : "Live revenue",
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
    activePipelinePhp,
    activePipelineCount,
    toyotaCloseRatePct,
    hardwareCloseRatePct,
    foodCloseRatePct,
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
