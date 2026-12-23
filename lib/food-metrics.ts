import {
  formatPhp,
  fmtRelativeAge,
  fmtShortDate,
  resolveManilaDay,
  resolveYearMonth,
} from "./live-format.ts";
import type {
  ToyotaCategoryStat,
  ToyotaLiveSnapshot,
  ToyotaMonthlyPoint,
  ToyotaPipelineStage,
  ToyotaTopProduct,
} from "@/lib/toyota-metrics";
import type { ActivityLog, OrgKpi, OrgRecord, OrgSummaryPanel, Product } from "@/lib/types";

export interface HmDailyStatData {
  d?: string;
  rev?: number;
  orders?: number;
  tips?: number;
  refunds?: number;
  voids?: number;
  avgPrepMin?: number;
  foodCostPct?: number;
  newCustomers?: number;
  cat?: Record<string, number>;
  type?: Record<string, number>;
}

export interface HmOrderItemData {
  name?: string;
  productName?: string;
  category?: string;
  qty?: number;
  quantity?: number;
  price?: number;
  lineTotal?: number;
}

export interface HmOrderData {
  id?: string;
  orderNumber?: string;
  customerName?: string;
  name?: string;
  customer?: string;
  table?: string | number;
  visitType?: string;
  status?: string;
  total?: number;
  amount?: number;
  category?: string;
  items?: HmOrderItemData[];
  createdAt?: string;
  created_at?: string;
  date?: string;
}

export interface HmProductData {
  id?: string;
  name?: string;
  title?: string;
  category?: string;
  daypart?: string;
  station?: string;
  price?: number;
  available?: boolean;
  isAvailable?: boolean;
  updatedAt?: string;
}

export interface HmCustomerData {
  id?: string;
  name?: string;
  status?: string;
  segment?: string;
  tier?: string;
}

export interface HmReservationData {
  id?: string;
  date?: string;
  name?: string;
  time?: string;
  venue?: string;
  guests?: number;
  status?: string;
}

export interface HmPurchaseOrderData {
  id?: string;
  qty?: number;
  date?: string;
  unit?: string;
  status?: string;
  supplier?: string;
  totalCost?: number;
  ingredient?: string;
}

export interface HmWastageData {
  id?: string;
  qty?: number;
  cost?: number;
  date?: string;
  name?: string;
  unit?: string;
  reason?: string;
}

export interface HmPromoData {
  id?: string;
  code?: string;
  active?: boolean;
  redemptions?: number;
}

export interface HmShiftData {
  id?: string;
  name?: string;
  role?: string;
  date?: string;
  clockedIn?: string;
}

export interface HmSettingsData {
  branch?: string;
  taxRate?: number;
  serviceRate?: number;
  onlineOrdering?: boolean;
  busyMode?: boolean;
}

export interface HmJsonRow<T> {
  id: string;
  data: T | null;
  updated_at?: string | null;
}

export interface FoodRawData {
  dailyStats: HmJsonRow<HmDailyStatData>[];
  orders: HmJsonRow<HmOrderData>[];
  products: HmJsonRow<HmProductData>[];
  customers: HmJsonRow<HmCustomerData>[];
  reservations: HmJsonRow<HmReservationData>[];
  purchaseOrders: HmJsonRow<HmPurchaseOrderData>[];
  wastage: HmJsonRow<HmWastageData>[];
  promos: HmJsonRow<HmPromoData>[];
  shifts: HmJsonRow<HmShiftData>[];
  settings: HmJsonRow<HmSettingsData>[];
}

export function computeFoodSnapshot(
  raw: FoodRawData,
  foodOrgId = "food-live",
  nowMs = Date.now()
): ToyotaLiveSnapshot {
  const dailyStats = raw.dailyStats ?? [];
  const orders = raw.orders ?? [];
  const rawProducts = raw.products ?? [];
  const customers = raw.customers ?? [];
  const reservations = raw.reservations ?? [];
  const purchaseOrders = raw.purchaseOrders ?? [];
  const wastage = raw.wastage ?? [];
  const promos = raw.promos ?? [];
  const shifts = raw.shifts ?? [];
  const settings = raw.settings?.[0]?.data ?? null;

  const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
  const orderTimestamp = (row: HmJsonRow<HmOrderData>) =>
    row.data?.createdAt ?? row.data?.created_at ?? row.data?.date ?? row.updated_at ?? "";

  const sortedStats = [...dailyStats].sort((a, b) =>
    (b.data?.d ?? b.id).localeCompare(a.data?.d ?? a.id)
  );
  const latestStat = sortedStats[0]?.data ?? null;
  const latestDate = latestStat?.d ?? sortedStats[0]?.id ?? "—";

  const statDates = new Set<string>();
  const monthAgg = new Map<string, { revenue: number; deals: number }>();
  const categoryAgg = new Map<string, ToyotaCategoryStat>();

  let statsRevenue = 0;
  let statsOrders = 0;
  let statsVoids = 0;
  let statsRefundedAmount = 0;

  for (const row of dailyStats) {
    const d = row.data;
    if (!d) continue;
    const dayStr = resolveManilaDay(d.d ?? row.id);
    if (dayStr) statDates.add(dayStr);

    const rev = Math.max(0, Number(d.rev ?? 0) || 0);
    const ord = Math.max(0, Number(d.orders ?? 0) || 0);
    const voids = Math.max(0, Number(d.voids ?? 0) || 0);
    const refunds = Math.max(0, Number(d.refunds ?? 0) || 0);

    statsRevenue += rev;
    statsOrders += ord;
    statsVoids += voids;
    statsRefundedAmount += refunds;

    const ym = resolveYearMonth(d.d ?? row.id);
    if (ym) {
      const curr = monthAgg.get(ym) ?? { revenue: 0, deals: 0 };
      curr.revenue += rev;
      curr.deals += ord;
      monthAgg.set(ym, curr);
    }

    for (const [catName, amount] of Object.entries(d.cat ?? {})) {
      const val = Math.max(0, Number(amount ?? 0) || 0);
      if (val <= 0) continue;
      const currCat = categoryAgg.get(catName) ?? { category: catName, units: 0, revenue: 0 };
      currCat.revenue += val;
      categoryAgg.set(catName, currCat);
    }
  }

  const productCatByName = new Map<string, string>();
  for (const row of rawProducts) {
    const pName = norm(row.data?.name ?? row.data?.title);
    const pCat = (row.data?.category ?? "").trim();
    if (pName && pCat) productCatByName.set(pName, pCat);
  }

  // Overlay any completed live hm_orders from days not yet persisted in hm_daily_stats
  const CLOSED_INVALID = new Set(["cancelled", "rejected", "refunded", "voided"]);
  const OPEN_STATUSES = new Set(["received", "accepted", "preparing", "ready", "on_hold", "served"]);

  let liveOrderRev = 0;
  let liveOrderCount = 0;
  let liveInvalidCount = 0;
  let openPipelineAmount = 0;
  let openPipelineCount = 0;
  const productAgg = new Map<string, ToyotaTopProduct>();

  for (const row of orders) {
    const o = row.data;
    if (!o) continue;
    const st = norm(o.status);
    const total = Math.max(0, Number(o.total ?? o.amount ?? 0) || 0);
    const rawDate = orderTimestamp(row) || null;
    const manilaDay = resolveManilaDay(rawDate);
    const alreadyInDailyStats = Boolean(manilaDay && statDates.has(manilaDay));

    if (OPEN_STATUSES.has(st)) {
      openPipelineCount += 1;
      openPipelineAmount += total;
      continue;
    }

    if (CLOSED_INVALID.has(st)) {
      if (!alreadyInDailyStats) liveInvalidCount += 1;
      continue;
    }

    if (st !== "completed") continue;

    if (!alreadyInDailyStats) {
      liveOrderRev += total;
      liveOrderCount += 1;
      const ym = resolveYearMonth(rawDate ?? null);
      if (ym) {
        const curr = monthAgg.get(ym) ?? { revenue: 0, deals: 0 };
        curr.revenue += total;
        curr.deals += 1;
        monthAgg.set(ym, curr);
      }
    }

    for (const item of o.items ?? []) {
      const name = (item.name ?? item.productName ?? "").trim();
      if (!name) continue;
      const qty = Math.max(1, Number(item.qty ?? item.quantity ?? 1) || 1);
      const rev = Math.max(
        0,
        Number(item.lineTotal ?? (Number(item.price ?? 0) || 0) * qty) || 0
      );
      const cat =
        (item.category ?? productCatByName.get(norm(name)) ?? o.category ?? "Kitchen").trim() ||
        "Kitchen";

      const currProd = productAgg.get(name) ?? {
        name,
        category: cat,
        units: 0,
        revenue: 0,
        orgName: "The Hungry Moon",
      };
      currProd.units += qty;
      currProd.revenue += rev;
      productAgg.set(name, currProd);

      if (!alreadyInDailyStats) {
        const currCat = categoryAgg.get(cat) ?? { category: cat, units: 0, revenue: 0 };
        currCat.units += qty;
        currCat.revenue += rev;
        categoryAgg.set(cat, currCat);
      }
    }
  }

  const completedRevenue = statsRevenue + liveOrderRev;
  const closedDealsCount = statsOrders + liveOrderCount;
  const totalVolume = closedDealsCount + statsVoids + liveInvalidCount;
  const avgDealValue = closedDealsCount > 0 ? Math.round(completedRevenue / closedDealsCount) : 0;
  const closeRatePct =
    totalVolume > 0 ? Math.round((closedDealsCount / totalVolume) * 100) : 0;

  const receivedPos = purchaseOrders.filter((p) => norm(p.data?.status) === "received").length;
  const wastageCost = wastage.reduce(
    (sum, w) => sum + Math.max(0, Number(w.data?.cost ?? 0) || 0),
    0
  );
  const pendingRes = reservations.filter((r) => norm(r.data?.status) === "pending").length;
  const confirmedRes = reservations.filter((r) => norm(r.data?.status) === "confirmed").length;
  const completedRes = reservations.filter((r) => {
    const s = norm(r.data?.status);
    return s === "completed" || s === "seated";
  }).length;
  const cancelledRes = reservations.filter((r) => {
    const s = norm(r.data?.status);
    return s === "cancelled" || s === "no-show";
  }).length;

  const latestRev = Math.max(0, Number(latestStat?.rev ?? 0) || 0);
  const latestOrders = Math.max(0, Number(latestStat?.orders ?? 0) || 0);
  const latestTips = Math.max(0, Number(latestStat?.tips ?? 0) || 0);
  const latestRefunds = Math.max(0, Number(latestStat?.refunds ?? 0) || 0);
  const latestFoodCost = Number(latestStat?.foodCostPct ?? 0) || 0;

  const kpis: OrgKpi[] = [
    {
      label: "Total revenue",
      value: formatPhp(completedRevenue),
      detail: `${closedDealsCount.toLocaleString("en-US")} orders · ${dailyStats.length.toLocaleString("en-US")} days`,
      icon: "boxes",
    },
    {
      label: "Latest day sales",
      value: formatPhp(latestRev),
      detail: `${latestOrders.toLocaleString("en-US")} orders · ${formatPhp(avgDealValue)} avg`,
      icon: "gauge",
    },
    {
      label: "Supplier orders",
      value: `${receivedPos} received`,
      detail: `${formatPhp(wastageCost)} wastage across ${wastage.length} logs`,
      icon: "warehouse",
    },
    {
      label: "Bookings & shifts",
      value: `${reservations.length} bookings`,
      detail: `${pendingRes} pending · ${shifts.length} shifts active`,
      icon: "shield-check",
    },
  ];

  const cancelledOrVoidedCount = statsVoids + liveInvalidCount;
  const stages: ToyotaPipelineStage[] =
    closedDealsCount > 0 || orders.length > 0
      ? [
          {
            id: "food-stage-completed",
            organization_id: foodOrgId,
            stage_name: "Completed Orders",
            count: closedDealsCount,
            color: "#32d583",
            sort_order: 1,
            detail: formatPhp(completedRevenue),
          },
          {
            id: "food-stage-open",
            organization_id: foodOrgId,
            stage_name: "In Progress",
            count: openPipelineCount,
            color: "#60a5fa",
            sort_order: 2,
            ...(openPipelineAmount > 0 ? { detail: formatPhp(openPipelineAmount) } : {}),
          },
          {
            id: "food-stage-res",
            organization_id: foodOrgId,
            stage_name: "Reservations",
            count: reservations.length,
            color: "#f5a524",
            sort_order: 3,
            detail: `${confirmedRes} confirmed · ${pendingRes} pending`,
          },
          {
            id: "food-stage-cancelled",
            organization_id: foodOrgId,
            stage_name: "Cancelled / Refunded",
            count: cancelledOrVoidedCount,
            color: "#91a0b7",
            sort_order: 4,
            ...(statsRefundedAmount > 0 ? { detail: `${formatPhp(statsRefundedAmount)} refunded` } : {}),
          },
        ]
      : [
          {
            id: "food-stage-res-confirmed",
            organization_id: foodOrgId,
            stage_name: "Confirmed Bookings",
            count: confirmedRes,
            color: "#32d583",
            sort_order: 1,
          },
          {
            id: "food-stage-res-pending",
            organization_id: foodOrgId,
            stage_name: "Pending Bookings",
            count: pendingRes,
            color: "#f5a524",
            sort_order: 2,
          },
          {
            id: "food-stage-res-completed",
            organization_id: foodOrgId,
            stage_name: "Completed / Seated",
            count: completedRes,
            color: "#60a5fa",
            sort_order: 3,
          },
          {
            id: "food-stage-res-cancelled",
            organization_id: foodOrgId,
            stage_name: "Cancelled",
            count: cancelledRes,
            color: "#91a0b7",
            sort_order: 4,
          },
        ];

  const orderRecords: OrgRecord[] = [...orders]
    .sort((a, b) => orderTimestamp(b).localeCompare(orderTimestamp(a)))
    .slice(0, 6)
    .map((row, idx) => {
      const o = row.data ?? {};
      return {
        id: `food-ord-${row.id}`,
        organization_id: foodOrgId,
        reference_code: o.orderNumber ?? o.id ?? row.id,
        customer_name: o.customerName ?? o.name ?? o.customer ?? "Guest",
        item_label: `${o.visitType ?? "Dine-In"}${o.table ? ` · Table ${o.table}` : ""}`,
        owner_or_metric: formatPhp(Number(o.total ?? o.amount ?? 0) || 0),
        status: o.status ? o.status.toUpperCase() : "RECEIVED",
        sort_order: idx,
        created_at: orderTimestamp(row) || new Date(nowMs).toISOString(),
      };
    });

  const reservationRecords: OrgRecord[] = [...reservations]
    .sort((a, b) => (b.data?.date ?? "").localeCompare(a.data?.date ?? ""))
    .slice(0, orderRecords.length > 0 ? 3 : 6)
    .map((row, idx) => {
      const r = row.data ?? {};
      return {
        id: `food-res-${row.id}`,
        organization_id: foodOrgId,
        reference_code: r.id ?? row.id,
        customer_name: r.name ?? "Guest",
        item_label: `${r.venue ?? "Celestial Hall"} · ${r.date ?? "—"} ${r.time ?? ""}`.trim(),
        owner_or_metric: `${r.guests ?? 2} guests`,
        status: r.status ?? "Pending",
        sort_order: 20 + idx,
        created_at: row.updated_at ?? new Date(nowMs).toISOString(),
      };
    });

  const poRecords: OrgRecord[] = [...purchaseOrders]
    .sort((a, b) => (b.data?.date ?? "").localeCompare(a.data?.date ?? ""))
    .slice(0, 3)
    .map((row, idx) => {
      const p = row.data ?? {};
      return {
        id: `food-po-${row.id}`,
        organization_id: foodOrgId,
        reference_code: p.id ?? row.id,
        customer_name: p.supplier ?? "Supplier",
        item_label: `${p.ingredient ?? "Supply"} (${p.qty ?? 0} ${p.unit ?? ""})`.trim(),
        owner_or_metric: formatPhp(Number(p.totalCost ?? 0) || 0),
        status: p.status ?? "Received",
        sort_order: 40 + idx,
        created_at: row.updated_at ?? new Date(nowMs).toISOString(),
      };
    });

  const products: Product[] = rawProducts.map((row) => {
    const p = row.data ?? {};
    const available = p.available !== false && p.isAvailable !== false;
    const price = Number(p.price ?? 0) || 0;
    return {
      id: `food-prod-${row.id}`,
      source_key: `food-prod-${row.id}`,
      organization_id: foodOrgId,
      name: (p.name ?? p.title ?? row.id).trim(),
      category: (p.category ?? "Kitchen").trim() || "Kitchen",
      unit_price_label: price > 0 ? formatPhp(price) : "Price TBD",
      availability: available ? (p.station ? `${p.station} · Available` : "Available") : "86'd",
      updated_label: fmtShortDate(p.updatedAt ?? row.updated_at ?? null),
      created_at: p.updatedAt ?? row.updated_at ?? new Date(nowMs).toISOString(),
      isLive: true,
      sku_or_ref: row.id,
      unit_price_php: price > 0 ? price : null,
      stock_quantity: null,
      organizations: { name: "The Hungry Moon", slug: "the-hungry-moon" },
    };
  });

  const monthlyRevenue: ToyotaMonthlyPoint[] = Array.from(monthAgg.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, stats]) => ({
      month,
      label: month,
      revenue: stats.revenue,
      deals: stats.deals,
    }));

  const topProducts: ToyotaTopProduct[] = Array.from(productAgg.values())
    .sort((a, b) => b.revenue - a.revenue || b.units - a.units)
    .slice(0, 8);

  const categoryMix: ToyotaCategoryStat[] = Array.from(categoryAgg.values()).sort(
    (a, b) => b.revenue - a.revenue || b.units - a.units
  );

  const orderActivities: ActivityLog[] = [...orders]
    .sort((a, b) => orderTimestamp(b).localeCompare(orderTimestamp(a)))
    .slice(0, 3)
    .map((row) => {
      const o = row.data ?? {};
      const ts = orderTimestamp(row) || new Date(nowMs).toISOString();
      return {
        id: `food-act-ord-${row.id}`,
        organization_id: foodOrgId,
        message: `The Hungry Moon: Order ${o.orderNumber ?? o.id ?? row.id} (${o.status ?? "received"}) · ${formatPhp(Number(o.total ?? o.amount ?? 0) || 0)}`,
        indicator_color: "#32d583",
        time_label: fmtRelativeAge(ts, nowMs),
        created_at: ts,
      };
    });

  const resActivities: ActivityLog[] = [...reservations]
    .sort(
      (a, b) =>
        (Date.parse(b.updated_at ?? b.data?.date ?? "") || 0) -
        (Date.parse(a.updated_at ?? a.data?.date ?? "") || 0)
    )
    .slice(0, 3)
    .map((row) => {
      const r = row.data ?? {};
      const ts = row.updated_at ?? r.date ?? new Date(nowMs).toISOString();
      return {
        id: `food-act-res-${row.id}`,
        organization_id: foodOrgId,
        message: `The Hungry Moon: Booking ${r.id ?? row.id} (${r.name ?? "Guest"}, ${r.guests ?? 2}p) · ${r.status ?? "Pending"}`,
        indicator_color: "#f97316",
        time_label: fmtRelativeAge(ts, nowMs),
        created_at: ts,
      };
    });

  const wasteActivities: ActivityLog[] = [...wastage]
    .sort(
      (a, b) =>
        (Date.parse(b.updated_at ?? b.data?.date ?? "") || 0) -
        (Date.parse(a.updated_at ?? a.data?.date ?? "") || 0)
    )
    .slice(0, 2)
    .map((row) => {
      const w = row.data ?? {};
      const ts = row.updated_at ?? w.date ?? new Date(nowMs).toISOString();
      return {
        id: `food-act-wst-${row.id}`,
        organization_id: foodOrgId,
        message: `The Hungry Moon: Wastage ${w.name ?? "Ingredient"} (${w.qty ?? 0} ${w.unit ?? ""}) · ${formatPhp(Number(w.cost ?? 0) || 0)}`,
        indicator_color: "#f5a524",
        time_label: fmtRelativeAge(ts, nowMs),
        created_at: ts,
      };
    });

  const activities = [...orderActivities, ...resActivities, ...wasteActivities]
    .sort((a, b) => (Date.parse(b.created_at ?? "") || 0) - (Date.parse(a.created_at ?? "") || 0))
    .slice(0, 5);

  const vipCount = customers.filter((c) => norm(c.data?.segment) === "vip").length;
  const activePromos = promos.filter((p) => p.data?.active).length;

  const summaryPanels: OrgSummaryPanel[] = [
    {
      title: "Latest daily summary",
      body: `${settings?.branch ?? "BGC Flagship"} • Latest (${latestDate}): ${formatPhp(latestRev)} (${latestOrders} orders) • Tips ${formatPhp(latestTips)} • Refunds ${formatPhp(latestRefunds)} • Food cost ${latestFoodCost}%.`,
    },
    {
      title: "Customers & supplies",
      body: `${customers.length} customers (${vipCount} VIP) • ${activePromos} active promos • ${receivedPos}/${purchaseOrders.length} supplier orders received • Total refunds ${formatPhp(statsRefundedAmount)}.`,
    },
  ];

  return {
    revenueCents: Math.round(completedRevenue * 100),
    completedRevenue,
    avgDealValue,
    closeRatePct,
    totalSalesCount: totalVolume,
    closedDealsCount,
    openPipelineAmount,
    openPipelineCount,
    customersCount: customers.length,
    totalUnits: rawProducts.length,
    readyUnits: rawProducts.filter((p) => p.data?.available !== false).length,
    reservedUnits: pendingRes,
    reservedPct: reservations.length > 0 ? Math.round((confirmedRes / reservations.length) * 100) : 0,
    lowStockCount: wastage.length,
    kpis,
    tableTitle: "Recent orders & bookings",
    tableColumns: ["Ref / ID", "Guest / Supplier", "Details", "Amount / Qty", "Status"],
    records: [...orderRecords, ...reservationRecords, ...poRecords].sort(
      (a, b) => (Date.parse(b.created_at ?? "") || 0) - (Date.parse(a.created_at ?? "") || 0)
    ),
    stages,
    summaryPanels,
    products,
    activities,
    monthlyRevenue,
    topProducts,
    categoryMix,
  };
}
