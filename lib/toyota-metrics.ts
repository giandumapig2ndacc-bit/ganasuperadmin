import { formatPhp, fmtRelativeAge, fmtShortDate, resolveYearMonth } from "./live-format.ts";
import type { ActivityLog, OrgKpi, OrgRecord, OrgSummaryPanel, PipelineStage, Product } from "@/lib/types";

export interface ToyotaVehicleRow {
  id: string;
  model: string;
  year: number | null;
  stock_no: string | null;
  category: string | null;
  status: string | null;
  price: number | null;
  updated_at: string | null;
}

export interface ToyotaUnitRow {
  id: string;
  model: string;
  year: number | null;
  available: number | null;
  reserved: number | null;
  status: string | null;
  updated_at: string | null;
}

export interface ToyotaCustomerRow {
  id: string;
  status: string | null;
}

export interface ToyotaSaleRow {
  id: string;
  reference: string | null;
  customer_name: string | null;
  vehicle_name: string | null;
  sale_date: string | null;
  status: string | null;
  amount: number | null;
}

export interface ToyotaTestDriveRow {
  id: string;
  customer_name: string | null;
  vehicle_name: string | null;
  preferred_date: string | null;
  advisor_name: string | null;
  status: string | null;
}

export interface ToyotaInquiryRow {
  id: string;
  category: string | null;
  status: string | null;
}

export interface ToyotaActivityRow {
  id: string;
  action: string | null;
  actor_name: string | null;
  area: string | null;
  created_at: string | null;
  status: string | null;
}

export interface ToyotaRawData {
  vehicles: ToyotaVehicleRow[];
  units: ToyotaUnitRow[];
  customers: ToyotaCustomerRow[];
  sales: ToyotaSaleRow[];
  testDrives: ToyotaTestDriveRow[];
  inquiries: ToyotaInquiryRow[];
  activityLog: ToyotaActivityRow[];
}

export interface ToyotaPipelineStage extends PipelineStage {
  detail?: string;
}

export interface ToyotaMonthlyPoint {
  month: string;
  label: string;
  revenue: number;
  deals: number;
}

export interface ToyotaTopProduct {
  name: string;
  category: string;
  units: number;
  revenue: number;
  orgName: string;
}

export interface ToyotaCategoryStat {
  category: string;
  units: number;
  revenue: number;
}

export interface ToyotaLiveSnapshot {
  revenueCents: number;
  completedRevenue: number;
  avgDealValue: number;
  closeRatePct: number;
  totalSalesCount: number;
  closedDealsCount: number;
  openPipelineAmount: number;
  openPipelineCount: number;
  customersCount: number;
  totalUnits: number;
  readyUnits: number;
  reservedUnits: number;
  reservedPct: number;
  lowStockCount: number;
  activeTestDrives?: number;
  kpis: OrgKpi[];
  tableTitle: string;
  tableColumns: string[];
  records: OrgRecord[];
  stages: ToyotaPipelineStage[];
  summaryPanels: OrgSummaryPanel[];
  products: Product[];
  activities: ActivityLog[];
  monthlyRevenue: ToyotaMonthlyPoint[];
  topProducts: ToyotaTopProduct[];
  categoryMix: ToyotaCategoryStat[];
}

export type ToyotaRealtimeEvent =
  | { type: "status"; status: "connecting" | "live" | "reconnecting" | "offline" }
  | { type: "snapshot"; payload: ToyotaLiveResult };

export function createToyotaBroadcastHub(deps: {
  startUpstream: (onChange: () => void, onStatus: (s: "connecting" | "live" | "reconnecting" | "offline") => void) => () => void;
  fetchSnapshot: () => Promise<ToyotaLiveResult>;
  debounceMs?: number;
  idleGraceMs?: number;
}) {
  const listeners = new Set<(ev: ToyotaRealtimeEvent) => void>();
  let stopUpstream: (() => void) | null = null;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let currentStatus: "connecting" | "live" | "reconnecting" | "offline" = "connecting";
  let inflight = false;
  let rerunPending = false;

  const broadcast = (ev: ToyotaRealtimeEvent) => {
    for (const fn of listeners) fn(ev);
  };

  const tearDownUpstream = () => {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    stopUpstream?.();
    stopUpstream = null;
    currentStatus = "connecting";
  };

  const runFetch = async () => {
    if (inflight) {
      rerunPending = true;
      return;
    }
    inflight = true;
    try {
      const payload = await deps.fetchSnapshot();
      broadcast({ type: "snapshot", payload });
    } catch (err) {
      broadcast({
        type: "snapshot",
        payload: {
          connected: false,
          fetchedAt: new Date().toISOString(),
          adminUrl: "",
          error: err instanceof Error ? err.message : "Live feed fetch failed.",
          snapshot: null,
        },
      });
    } finally {
      inflight = false;
      if (rerunPending && listeners.size > 0) {
        rerunPending = false;
        void runFetch();
      }
    }
  };

  const scheduleRefresh = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      void runFetch();
    }, deps.debounceMs ?? 200);
  };

  return {
    subscribe(listener: (ev: ToyotaRealtimeEvent) => void) {
      if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
      listeners.add(listener);
      listener({ type: "status", status: currentStatus });

      if (!stopUpstream) {
        currentStatus = "connecting";
        stopUpstream = deps.startUpstream(scheduleRefresh, (status) => {
          currentStatus = status;
          broadcast({ type: "status", status });
        });
      }

      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          const grace = deps.idleGraceMs ?? 0;
          if (grace > 0) {
            idleTimer = setTimeout(() => {
              idleTimer = null;
              if (listeners.size === 0) tearDownUpstream();
            }, grace);
          } else {
            tearDownUpstream();
          }
        }
      };
    },
    listenerCount: () => listeners.size,
  };
}

export interface ToyotaLiveResult {
  connected: boolean;
  stale?: boolean;
  fetchedAt: string;
  adminUrl: string;
  error?: string;
  snapshot: ToyotaLiveSnapshot | null;
}

export function mergeLiveUpdate(
  prev: ToyotaLiveResult | null,
  next: ToyotaLiveResult
): ToyotaLiveResult {
  if (next.connected && next.snapshot) {
    return { ...next, stale: Boolean(next.stale) };
  }
  if (prev?.snapshot) {
    return {
      ...prev,
      connected: true,
      stale: true,
      error: next.error ?? prev.error,
    };
  }
  return next;
}

export function computeToyotaSnapshot(
  raw: ToyotaRawData,
  toyotaOrgId = "toyota-live",
  nowMs = Date.now()
): ToyotaLiveSnapshot {
  const sales = raw.sales ?? [];
  const units = raw.units ?? [];
  const vehicles = raw.vehicles ?? [];
  const customers = raw.customers ?? [];
  const testDrives = raw.testDrives ?? [];
  const inquiries = raw.inquiries ?? [];
  const activityLog = raw.activityLog ?? [];

  const normStatus = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

  const completedSales = sales.filter((s) => normStatus(s.status) === "completed");
  const processingSales = sales.filter((s) => normStatus(s.status) === "processing");
  const pendingSales = sales.filter((s) => normStatus(s.status) === "pending");
  const cancelledSales = sales.filter((s) => normStatus(s.status) === "cancelled");

  const sumAmount = (rows: ToyotaSaleRow[]) =>
    rows.reduce((sum, r) => sum + Math.max(0, Number(r.amount ?? 0) || 0), 0);

  const completedRevenue = sumAmount(completedSales);
  const processingRevenue = sumAmount(processingSales);
  const pendingRevenue = sumAmount(pendingSales);
  const cancelledRevenue = sumAmount(cancelledSales);

  const closedDealsCount = completedSales.length;
  const totalSalesCount = sales.length;
  const avgDealValue = closedDealsCount > 0 ? Math.round(completedRevenue / closedDealsCount) : 0;
  const closeRatePct =
    totalSalesCount > 0 ? Math.round((closedDealsCount / totalSalesCount) * 100) : 0;
  const openPipelineCount = pendingSales.length + processingSales.length;
  const openPipelineAmount = pendingRevenue + processingRevenue;

  const readyUnits = units.reduce((sum, u) => sum + Math.max(0, Number(u.available ?? 0) || 0), 0);
  const reservedUnits = units.reduce((sum, u) => sum + Math.max(0, Number(u.reserved ?? 0) || 0), 0);
  const totalUnits = readyUnits + reservedUnits;
  const reservedPct = totalUnits > 0 ? Math.round((reservedUnits / totalUnits) * 100) : 0;
  const lowStockCount = units.filter((u) => {
    const avail = Number(u.available ?? 0) || 0;
    return avail <= 1 || normStatus(u.status).includes("low");
  }).length;

  const confirmedDrives = testDrives.filter((d) => {
    const st = normStatus(d.status);
    return st === "confirmed" || st === "scheduled";
  }).length;
  const completedDrives = testDrives.filter((d) => normStatus(d.status) === "completed").length;
  const rescheduleDrives = testDrives.filter((d) => normStatus(d.status).includes("resched")).length;

  const activeCustomers = customers.filter((c) => normStatus(c.status) === "active").length;
  const newCustomers = customers.filter((c) => normStatus(c.status) === "new").length;
  const followUpCustomers = customers.filter((c) => normStatus(c.status).includes("follow")).length;

  const completedInquiries = inquiries.filter((i) => normStatus(i.status) === "completed").length;

  const kpis: OrgKpi[] = [
    {
      label: "Total revenue",
      value: formatPhp(completedRevenue),
      detail: `${closedDealsCount} completed sales`,
      icon: "boxes",
    },
    {
      label: "Avg sale value",
      value: formatPhp(avgDealValue),
      detail: `${closeRatePct}% completed across ${totalSalesCount} sales`,
      icon: "gauge",
    },
    {
      label: "Vehicle stock",
      value: `${totalUnits.toLocaleString("en-US")} ${totalUnits === 1 ? "vehicle" : "vehicles"}`,
      detail: `${readyUnits} ready · ${reservedUnits} reserved (${reservedPct}%)`,
      icon: "warehouse",
    },
    {
      label: "Test drives",
      value: `${confirmedDrives} active`,
      detail: `${completedDrives} completed · ${rescheduleDrives} rescheduled`,
      icon: "shield-check",
    },
  ];

  const sharePct = (count: number) =>
    totalSalesCount > 0 ? Math.round((count / totalSalesCount) * 100) : 0;

  const stages: ToyotaPipelineStage[] = [
    {
      id: "toyota-stage-completed",
      organization_id: toyotaOrgId,
      stage_name: "Completed",
      count: completedSales.length,
      color: "#32d583",
      sort_order: 1,
      detail: `${sharePct(completedSales.length)}% · ${formatPhp(completedRevenue)}`,
    },
    {
      id: "toyota-stage-processing",
      organization_id: toyotaOrgId,
      stage_name: "Processing",
      count: processingSales.length,
      color: "#60a5fa",
      sort_order: 2,
      detail: `${sharePct(processingSales.length)}% · ${formatPhp(processingRevenue)}`,
    },
    {
      id: "toyota-stage-pending",
      organization_id: toyotaOrgId,
      stage_name: "Pending",
      count: pendingSales.length,
      color: "#f5a524",
      sort_order: 3,
      detail: `${sharePct(pendingSales.length)}% · ${formatPhp(pendingRevenue)}`,
    },
    {
      id: "toyota-stage-cancelled",
      organization_id: toyotaOrgId,
      stage_name: "Cancelled",
      count: cancelledSales.length,
      color: "#91a0b7",
      sort_order: 4,
      detail: `${sharePct(cancelledSales.length)}% · ${formatPhp(cancelledRevenue)}`,
    },
  ];

  const recentSalesRecords: OrgRecord[] = sales.slice(0, 6).map((s, idx) => ({
    id: `toyota-sale-${s.id}`,
    organization_id: toyotaOrgId,
    reference_code: s.reference ?? `SALE-${idx + 1}`,
    customer_name: s.customer_name ?? "Customer",
    item_label: s.vehicle_name ?? "Vehicle",
    owner_or_metric: formatPhp(Number(s.amount ?? 0) || 0),
    status: s.status ?? "Pending",
    sort_order: idx,
    created_at: s.sale_date ?? new Date(nowMs).toISOString(),
  }));

  const activeDriveRecords: OrgRecord[] = testDrives
    .filter((d) => {
      const st = normStatus(d.status);
      return st === "confirmed" || st === "scheduled" || st.includes("resched");
    })
    .slice(0, 3)
    .map((d, idx) => ({
      id: `toyota-drive-${d.id}`,
      organization_id: toyotaOrgId,
      reference_code: "TEST-DRIVE",
      customer_name: d.customer_name ?? "Guest",
      item_label: d.vehicle_name ?? "Vehicle",
      owner_or_metric: d.advisor_name ?? "Advisor",
      status: d.status ?? "Confirmed",
      sort_order: 100 + idx,
      created_at: d.preferred_date ?? new Date(nowMs).toISOString(),
    }));

  const unitMap = new Map<string, ToyotaUnitRow>();
  for (const u of units) {
    unitMap.set(`${(u.model ?? "").toLowerCase()}|${u.year ?? ""}`, u);
  }

  const products: Product[] = vehicles.map((v) => {
    const unitMatch = unitMap.get(`${(v.model ?? "").toLowerCase()}|${v.year ?? ""}`);
    const avail = unitMatch?.available ?? null;
    const availabilityLabel =
      avail !== null ? `${avail} ${avail === 1 ? "unit" : "units"}` : v.status ?? "Available";
    const price = Number(v.price ?? 0) || 0;
    return {
      id: `toyota-veh-${v.id}`,
      source_key: `toyota-veh-${v.id}`,
      organization_id: toyotaOrgId,
      name: v.year ? `Toyota ${v.model} ${v.year}` : `Toyota ${v.model}`,
      category: v.category ?? "Vehicle",
      unit_price_label: price > 0 ? formatPhp(price) : "Price TBD",
      availability: availabilityLabel,
      updated_label: fmtShortDate(v.updated_at),
      created_at: v.updated_at ?? new Date(nowMs).toISOString(),
      isLive: true,
      sku_or_ref: v.stock_no?.trim() || null,
      unit_price_php: price > 0 ? price : null,
      stock_quantity: avail,
      organizations: { name: "Toyota Dealership", slug: "toyota-dealership" },
    };
  });

  const activities: ActivityLog[] = activityLog.slice(0, 5).map((a) => ({
    id: `toyota-act-${a.id}`,
    organization_id: toyotaOrgId,
    message: `Toyota Dealership: ${a.action ?? "Activity"}${a.actor_name ? ` (${a.actor_name})` : ""}`,
    indicator_color: "#f5a524",
    time_label: fmtRelativeAge(a.created_at, nowMs),
    created_at: a.created_at ?? new Date(nowMs).toISOString(),
  }));

  const vehicleCategoryMap = new Map<string, string>();
  for (const v of vehicles) {
    const key = (v.model ?? "").trim().toLowerCase();
    if (key && v.category) {
      vehicleCategoryMap.set(key, v.category);
    }
  }

  const resolveVehicleCategory = (vehicleName: string | null): string => {
    const rawName = (vehicleName ?? "").trim().toLowerCase();
    if (!rawName) return "Vehicle";
    const stripped = rawName.replace(/^toyota\s+/, "");
    return vehicleCategoryMap.get(rawName) ?? vehicleCategoryMap.get(stripped) ?? "Vehicle";
  };

  const monthAgg = new Map<string, { revenue: number; deals: number }>();
  const productAgg = new Map<string, ToyotaTopProduct>();
  const categoryAgg = new Map<string, ToyotaCategoryStat>();

  for (const sale of completedSales) {
    const amount = Math.max(0, Number(sale.amount ?? 0) || 0);
    const ym = resolveYearMonth(sale.sale_date);
    if (ym) {
      const currMonth = monthAgg.get(ym) ?? { revenue: 0, deals: 0 };
      currMonth.revenue += amount;
      currMonth.deals += 1;
      monthAgg.set(ym, currMonth);
    }

    const modelName = (sale.vehicle_name ?? "").trim() || "Toyota Vehicle";
    const category = resolveVehicleCategory(modelName);
    const currProd = productAgg.get(modelName) ?? {
      name: modelName,
      category,
      units: 0,
      revenue: 0,
      orgName: "Toyota Dealership",
    };
    currProd.units += 1;
    currProd.revenue += amount;
    productAgg.set(modelName, currProd);

    const currCat = categoryAgg.get(category) ?? { category, units: 0, revenue: 0 };
    currCat.units += 1;
    currCat.revenue += amount;
    categoryAgg.set(category, currCat);
  }

  const monthlyRevenue: ToyotaMonthlyPoint[] = Array.from(monthAgg.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, stats]) => ({
      month,
      label: month,
      revenue: stats.revenue,
      deals: stats.deals,
    }));

  const topProducts: ToyotaTopProduct[] = Array.from(productAgg.values())
    .sort((a, b) => b.units - a.units || b.revenue - a.revenue)
    .slice(0, 8);

  const categoryMix: ToyotaCategoryStat[] = Array.from(categoryAgg.values()).sort(
    (a, b) => b.revenue - a.revenue || b.units - a.units
  );

  const summaryPanels: OrgSummaryPanel[] = [
    {
      title: "Stock summary",
      body: `${totalUnits} total vehicles across ${vehicles.length} models • ${readyUnits} ready • ${reservedUnits} reserved • ${lowStockCount} low-stock models.`,
    },
    {
      title: "Customers & inquiries",
      body: `${customers.length} customers (${activeCustomers} active, ${newCustomers} new, ${followUpCustomers} follow-up) • Pending sales ${formatPhp(openPipelineAmount)} (${openPipelineCount} active) • ${inquiries.length} inquiries (${completedInquiries} completed).`,
    },
  ];

  return {
    revenueCents: Math.round(completedRevenue * 100),
    completedRevenue,
    avgDealValue,
    closeRatePct,
    totalSalesCount,
    closedDealsCount,
    openPipelineAmount,
    openPipelineCount,
    customersCount: customers.length,
    totalUnits,
    readyUnits,
    reservedUnits,
    reservedPct,
    lowStockCount,
    activeTestDrives: confirmedDrives,
    kpis,
    tableTitle: "Recent sales & test drives",
    tableColumns: ["Reference", "Customer", "Vehicle", "Amount / Advisor", "Status"],
    records: [...recentSalesRecords, ...activeDriveRecords],
    stages,
    summaryPanels,
    products,
    activities,
    monthlyRevenue,
    topProducts,
    categoryMix,
  };
}

export async function fetchPagedRows<T>(
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { message: string; code?: string } | null }>,
  pageSize = 1000,
  maxPages = 10
): Promise<{ data: T[] | null; error: { message: string; code?: string } | null }> {
  const rows: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) return { data: null, error };
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }
  return { data: rows, error: null };
}
