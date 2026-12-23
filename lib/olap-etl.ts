import { formatPhp, resolveManilaDay } from "./live-format.ts";
import type { FoodRawData } from "@/lib/food-metrics";
import type { HardwareRawData } from "@/lib/hardware-metrics";
import type { ToyotaLiveSnapshot, ToyotaRawData } from "@/lib/toyota-metrics";

export type OlapDimId =
  | "year"
  | "quarter"
  | "month"
  | "week"
  | "day"
  | "weekday"
  | "sector"
  | "org_slug"
  | "org_name"
  | "category"
  | "sub_group"
  | "item_name"
  | "customer_segment"
  | "customer_name"
  | "channel"
  | "payment_method"
  | "status_group"
  | "raw_status";

export type OlapMeasureId =
  | "completed_revenue_php"
  | "revenue_php"
  | "pipeline_revenue_php"
  | "order_count"
  | "quantity"
  | "avg_order_value_php"
  | "refund_or_void_php"
  | "gross_margin_php";

export type OlapCompareMode = "" | "MoM" | "QoQ" | "YoY";
export type OlapChartType = "bar" | "line" | "stacked" | "pie";

export interface OlapDimMeta {
  id: OlapDimId;
  label: string;
  hierarchy: "time" | "catalog" | "customer" | "channel" | "status";
  drillDownTo?: OlapDimId;
}

export interface OlapMeasureMeta {
  id: OlapMeasureId;
  label: string;
  shortLabel: string;
  format: "php" | "int";
}

export const OLAP_DIMENSIONS: OlapDimMeta[] = [
  { id: "year", label: "Year", hierarchy: "time", drillDownTo: "quarter" },
  { id: "quarter", label: "Quarter", hierarchy: "time", drillDownTo: "month" },
  { id: "month", label: "Month", hierarchy: "time", drillDownTo: "week" },
  { id: "week", label: "Week", hierarchy: "time", drillDownTo: "day" },
  { id: "day", label: "Day", hierarchy: "time" },
  { id: "weekday", label: "Day of Week", hierarchy: "time" },
  { id: "sector", label: "Industry", hierarchy: "catalog", drillDownTo: "org_name" },
  { id: "org_name", label: "Business", hierarchy: "catalog", drillDownTo: "category" },
  { id: "category", label: "Category", hierarchy: "catalog", drillDownTo: "sub_group" },
  { id: "sub_group", label: "Brand / Group", hierarchy: "catalog", drillDownTo: "item_name" },
  { id: "item_name", label: "Product", hierarchy: "catalog" },
  { id: "customer_segment", label: "Customer Type", hierarchy: "customer", drillDownTo: "customer_name" },
  { id: "customer_name", label: "Customer", hierarchy: "customer" },
  { id: "channel", label: "Sales Channel", hierarchy: "channel", drillDownTo: "payment_method" },
  { id: "payment_method", label: "Payment Method", hierarchy: "channel" },
  { id: "status_group", label: "Order Status", hierarchy: "status", drillDownTo: "raw_status" },
  { id: "raw_status", label: "Exact Status", hierarchy: "status" },
];

export const OLAP_MEASURES: OlapMeasureMeta[] = [
  { id: "completed_revenue_php", label: "Completed Revenue", shortLabel: "Revenue", format: "php" },
  { id: "revenue_php", label: "Total Sales (All)", shortLabel: "All Sales", format: "php" },
  { id: "pipeline_revenue_php", label: "Pending Sales", shortLabel: "Pending", format: "php" },
  { id: "order_count", label: "Orders", shortLabel: "Orders", format: "int" },
  { id: "quantity", label: "Items Sold", shortLabel: "Items", format: "int" },
  { id: "avg_order_value_php", label: "Average Order", shortLabel: "Avg Order", format: "php" },
  { id: "refund_or_void_php", label: "Cancelled / Refunded", shortLabel: "Cancelled", format: "php" },
  { id: "gross_margin_php", label: "Gross Profit", shortLabel: "Profit", format: "php" },
];

export const OLAP_PIVOT_COL_DIMS: OlapDimId[] = [
  "year",
  "quarter",
  "month",
  "sector",
  "org_name",
  "category",
  "customer_segment",
  "channel",
  "payment_method",
  "status_group",
];

const OLAP_TIME_PRIORITY: OlapDimId[] = ["day", "week", "month", "quarter", "year"];

export function getValidCompareModes(
  rowDims: OlapDimId[],
  colDims: OlapDimId[]
): OlapCompareMode[] {
  if (colDims.length > 0) return [];
  const timeDim = OLAP_TIME_PRIORITY.find((d) => rowDims.includes(d));
  switch (timeDim) {
    case "day":
    case "month":
      return ["MoM", "YoY"];
    case "quarter":
      return ["QoQ", "YoY"];
    case "week":
    case "year":
      return ["YoY"];
    default:
      return [];
  }
}

export function reconcileStatusMeasures(
  measures: OlapMeasureId[],
  statusFilter: string | string[] | undefined
): OlapMeasureId[] {
  const promote = (target: OlapMeasureId): OlapMeasureId[] => [
    target,
    ...measures.filter((m) => m !== target),
  ];
  const values = Array.isArray(statusFilter)
    ? statusFilter
    : statusFilter
    ? [statusFilter]
    : [];
  const primary = measures[0];

  if (values.length > 0 && !values.includes("Completed")) {
    const onlyPending = values.length === 1 && values[0] === "Active Pipeline";
    const onlyCancelled = values.length === 1 && values[0] === "Cancelled / Voided";
    const isRevMetric =
      primary === "completed_revenue_php" ||
      primary === "pipeline_revenue_php" ||
      primary === "refund_or_void_php" ||
      primary === "revenue_php";
    if (!isRevMetric) return measures;
    if (onlyPending) return promote("pipeline_revenue_php");
    if (onlyCancelled) return promote("refund_or_void_php");
    return promote("revenue_php");
  }

  if (
    (primary === "pipeline_revenue_php" || primary === "refund_or_void_php") &&
    measures.includes("completed_revenue_php")
  ) {
    return promote("completed_revenue_php");
  }

  return measures;
}

export interface OlapFilters {
  date_from?: string;
  date_to?: string;
  [dim: string]: string | string[] | undefined;
}

export interface OlapQueryConfig {
  measures: OlapMeasureId[];
  row_dims: OlapDimId[];
  col_dims: OlapDimId[];
  filters: OlapFilters;
  mode?: "rollup" | "cube";
  top_n?: number | null;
  compare?: OlapCompareMode;
  chartType?: OlapChartType;
  heatmap?: boolean;
}

export interface OlapRow {
  [key: string]: string | number | boolean | null | undefined;
  _gmask: number;
  is_grand_total: boolean;
  is_subtotal: boolean;
  pct_of_total?: number | null;
  running_total?: number | null;
  prev_value?: number | null;
  growth_pct?: number | null;
}

export interface OlapFacets {
  org_name?: string[];
  org_slug?: string[];
  sector?: string[];
  category?: string[];
  channel?: string[];
  payment_method?: string[];
  status_group?: string[];
  year?: string[];
  min_date?: string | null;
  max_date?: string | null;
}

export interface OlapQueryResult {
  rows: OlapRow[];
  totals: OlapRow;
  facets: OlapFacets | null;
  meta: {
    row_dims: OlapDimId[];
    col_dims: OlapDimId[];
    measures: OlapMeasureId[];
    compare: string | null;
    mode: string;
    top_n: number | null;
  };
}

export interface OlapSavedView {
  id: string;
  name: string;
  config: OlapQueryConfig;
  created_at: string;
  updated_at: string;
}

export interface OlapSubsidiarySyncEntry {
  status: "synced" | "cached_retained" | "snapshot_fallback" | "offline";
  rows: number;
  error?: string;
}

export interface OlapRefreshRun {
  id: number;
  refreshed_at: string;
  fact_rows: number;
  subsidiary_status: Record<string, OlapSubsidiarySyncEntry>;
  duration_ms: number;
}

export interface OlapStagingRow {
  source_row_key: string;
  org_slug: string;
  org_name: string;
  sector: string;
  accent_color: string;
  source_order_key: string;
  source_grain: "line_item" | "daily_rollup";
  sale_date: string;
  category: string;
  sub_group: string;
  item_name: string;
  sku_or_ref: string;
  customer_name: string;
  customer_segment: string;
  customer_status: string;
  channel: string;
  payment_method: string;
  status_group: "Completed" | "Active Pipeline" | "Cancelled / Voided";
  raw_status: string;
  revenue_php: number;
  completed_revenue_php: number;
  pipeline_revenue_php: number;
  quantity: number;
  order_count_weight: number;
  refund_or_void_php: number;
  cost_php: number | null;
}

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
};
const round2 = (v: number) => Math.round(v * 100) / 100;
const todayManila = () => resolveManilaDay(new Date().toISOString()) ?? "2026-12-01";

function allocateIntegersByWeight(total: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const cleanTotal = Math.max(0, Math.round(total));
  const sum = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (cleanTotal === 0 || sum <= 0) return weights.map(() => 0);

  const exact = weights.map((w) => (Math.max(0, w) / sum) * cleanTotal);
  const floors = exact.map((v) => Math.floor(v));
  const remainder = cleanTotal - floors.reduce((s, v) => s + v, 0);
  const order = exact
    .map((v, idx) => ({ idx, frac: v - floors[idx] }))
    .sort((a, b) => b.frac - a.frac);
  for (let i = 0; i < remainder; i++) {
    floors[order[i].idx] += 1;
  }
  return floors;
}

export function normalizeToyotaForOlap(
  raw: ToyotaRawData,
  fallbackDate = todayManila()
): OlapStagingRow[] {
  const vehicles = raw.vehicles ?? [];
  const sales = raw.sales ?? [];
  const vehicleByName = new Map<string, { category: string; year: string; stockNo: string }>();

  for (const v of vehicles) {
    const model = (v.model ?? "").trim().toLowerCase();
    if (!model) continue;
    const info = {
      category: (v.category ?? "Vehicle").trim() || "Vehicle",
      year: v.year ? String(v.year) : "Standard",
      stockNo: (v.stock_no ?? "—").trim() || "—",
    };
    vehicleByName.set(model, info);
    vehicleByName.set(`toyota ${model}`, info);
  }

  return sales.map((s) => {
    const st = norm(s.status);
    const amount = round2(num(s.amount));
    const statusGroup: OlapStagingRow["status_group"] =
      st === "completed"
        ? "Completed"
        : st === "cancelled" || st === "refunded" || st === "voided"
        ? "Cancelled / Voided"
        : "Active Pipeline";

    const vName = (s.vehicle_name ?? "").trim() || "Toyota Vehicle";
    const vKey = vName.toLowerCase();
    const vInfo =
      vehicleByName.get(vKey) ??
      vehicleByName.get(vKey.replace(/^toyota\s+/, "")) ?? {
        category: "Vehicle",
        year: "Standard",
        stockNo: "—",
      };

    const saleDate = resolveManilaDay(s.sale_date) ?? fallbackDate;

    return {
      source_row_key: `toyota:sale:${s.id}`,
      org_slug: "toyota-dealership",
      org_name: "Toyota Dealership",
      sector: "Automotive",
      accent_color: "#f5a524",
      source_order_key: `toyota:ord:${s.id}`,
      source_grain: "line_item",
      sale_date: saleDate,
      category: vInfo.category,
      sub_group: vInfo.year,
      item_name: vName,
      sku_or_ref: vInfo.stockNo.trim() || "—",
      customer_name: (s.customer_name ?? "Dealership Client").trim() || "Dealership Client",
      customer_segment: "Automotive Retail",
      customer_status: "Active",
      channel: "Dealership Sale",
      payment_method: "Dealership Financing / Cash",
      status_group: statusGroup,
      raw_status: (s.status ?? "Pending").trim() || "Pending",
      revenue_php: amount,
      completed_revenue_php: statusGroup === "Completed" ? amount : 0,
      pipeline_revenue_php: statusGroup === "Active Pipeline" ? amount : 0,
      quantity: 1,
      order_count_weight: 0,
      refund_or_void_php: statusGroup === "Cancelled / Voided" ? amount : 0,
      cost_php: null,
    };
  });
}

export function normalizeHardwareForOlap(
  raw: HardwareRawData,
  fallbackDate = todayManila()
): OlapStagingRow[] {
  const catById = new Map((raw.categories ?? []).map((c) => [c.id, c.name]));
  const prodById = new Map((raw.products ?? []).map((p) => [p.id, p]));
  const itemsByOrderId = new Map<string, HardwareRawData["orderItems"]>();
  for (const item of raw.orderItems ?? []) {
    const list = itemsByOrderId.get(item.order_id) ?? [];
    list.push(item);
    itemsByOrderId.set(item.order_id, list);
  }

  const rows: OlapStagingRow[] = [];

  for (const o of raw.orders ?? []) {
    const st = norm(o.status);
    const statusGroup: OlapStagingRow["status_group"] =
      st === "completed"
        ? "Completed"
        : st === "cancelled" || st === "refunded"
        ? "Cancelled / Voided"
        : "Active Pipeline";

    const saleDate = resolveManilaDay(o.created_at) ?? fallbackDate;
    const customerName = (o.company_name || o.customer_name || "Walk-in").trim();
    const customerSegment = o.company_name ? "B2B Contractor" : "Retail";
    const channel = o.fulfillment
      ? o.fulfillment.charAt(0).toUpperCase() + o.fulfillment.slice(1).toLowerCase()
      : "Pickup";
    const payment = o.payment_method
      ? o.payment_method.toUpperCase() === "GCASH"
        ? "GCash"
        : o.payment_method.charAt(0).toUpperCase() + o.payment_method.slice(1).toLowerCase()
      : "Cash";

    const items = itemsByOrderId.get(o.id) ?? [];
    if (items.length === 0) {
      const orderTotal = round2(num(o.total));
      rows.push({
        source_row_key: `hw:order:${o.id}`,
        org_slug: "hardware-services",
        org_name: "Hardware Services",
        sector: "Hardware & Construction",
        accent_color: "#60a5fa",
        source_order_key: `hw:ord:${o.id}`,
        source_grain: "line_item",
        sale_date: saleDate,
        category: "Hardware",
        sub_group: "General",
        item_name: o.order_number ?? "Hardware Order",
        sku_or_ref: "HARDWARE-ORDER",
        customer_name: customerName,
        customer_segment: customerSegment,
        customer_status: "Active",
        channel,
        payment_method: payment,
        status_group: statusGroup,
        raw_status: o.status ?? "Pending",
        revenue_php: orderTotal,
        completed_revenue_php: statusGroup === "Completed" ? orderTotal : 0,
        pipeline_revenue_php: statusGroup === "Active Pipeline" ? orderTotal : 0,
        quantity: 1,
        order_count_weight: 0,
        refund_or_void_php: statusGroup === "Cancelled / Voided" ? orderTotal : 0,
        cost_php: null,
      });
      continue;
    }

    // Reconcile line totals to order.total when order discounts/fees exist so grand total matches OLTP orders.
    const rawLineSum = items.reduce(
      (sum, it) => sum + num(it.line_total ?? num(it.unit_price) * Math.max(1, num(it.quantity || 1))),
      0
    );
    const orderTotal = num(o.total);
    const scale = rawLineSum > 0 ? orderTotal / rawLineSum : 0;

    for (const it of items) {
      const prod = it.product_id ? prodById.get(it.product_id) : undefined;
      const qty = Math.max(1, num(it.quantity || 1));
      const baseLine = num(it.line_total ?? num(it.unit_price) * qty);
      const lineRev = round2(baseLine * scale);
      const cost =
        prod?.cost_price != null && Number.isFinite(Number(prod.cost_price))
          ? round2(Math.max(0, Number(prod.cost_price)) * qty)
          : null;

      rows.push({
        source_row_key: `hw:item:${it.id}`,
        org_slug: "hardware-services",
        org_name: "Hardware Services",
        sector: "Hardware & Construction",
        accent_color: "#60a5fa",
        source_order_key: `hw:ord:${o.id}`,
        source_grain: "line_item",
        sale_date: saleDate,
        category: (prod?.category_id && catById.get(prod.category_id)) || "Hardware",
        sub_group: (prod?.brand ?? "House Brand").trim() || "House Brand",
        item_name: (it.product_name ?? prod?.name ?? "Hardware Item").trim(),
        sku_or_ref: (prod?.sku ?? "").trim() || "—",
        customer_name: customerName,
        customer_segment: customerSegment,
        customer_status: "Active",
        channel,
        payment_method: payment,
        status_group: statusGroup,
        raw_status: o.status ?? "Pending",
        revenue_php: lineRev,
        completed_revenue_php: statusGroup === "Completed" ? lineRev : 0,
        pipeline_revenue_php: statusGroup === "Active Pipeline" ? lineRev : 0,
        quantity: qty,
        order_count_weight: 0,
        refund_or_void_php: statusGroup === "Cancelled / Voided" ? lineRev : 0,
        cost_php: statusGroup === "Completed" ? cost : null,
      });
    }
  }

  return rows;
}

export function normalizeFoodForOlap(
  raw: FoodRawData,
  fallbackDate = todayManila()
): OlapStagingRow[] {
  const rows: OlapStagingRow[] = [];
  const statDates = new Set<string>();
  const productMeta = new Map<string, { id: string; station: string; category: string }>();

  for (const p of raw.products ?? []) {
    const name = (p.data?.name ?? p.data?.title ?? "").trim().toLowerCase();
    if (!name) continue;
    productMeta.set(name, {
      id: p.id,
      station: (p.data?.station ?? p.data?.daypart ?? "Kitchen").trim() || "Kitchen",
      category: (p.data?.category ?? "Kitchen").trim() || "Kitchen",
    });
  }

  // 1. Historical daily rollups from hm_daily_stats (sliced by category, exact order_count_weight on first slice)
  for (const row of raw.dailyStats ?? []) {
    const d = row.data;
    if (!d) continue;
    const dayStr = resolveManilaDay(d.d ?? row.id);
    if (!dayStr) continue;
    statDates.add(dayStr);

    const rev = round2(num(d.rev));
    const ord = Math.round(num(d.orders));
    const refunds = round2(num(d.refunds));
    const foodCostPct = num(d.foodCostPct);
    const catEntries = Object.entries(d.cat ?? {}).filter(([, val]) => num(val) > 0);

    if (catEntries.length === 0) {
      if (rev <= 0 && ord <= 0 && refunds <= 0) continue;
      rows.push({
        source_row_key: `food:daily:${dayStr}:all`,
        org_slug: "the-hungry-moon",
        org_name: "The Hungry Moon",
        sector: "Culinary & Hospitality",
        accent_color: "#f97316",
        source_order_key: `food:daily:${dayStr}`,
        source_grain: "daily_rollup",
        sale_date: dayStr,
        category: "Kitchen",
        sub_group: "Daily Rollup",
        item_name: "Daily Culinary Summary",
        sku_or_ref: "DAILY-SUMMARY",
        customer_name: "Daily Guests",
        customer_segment: "Walk-in / Daily Rollup",
        customer_status: "Active",
        channel: "Daily Rollup",
        payment_method: "Mixed POS",
        status_group: "Completed",
        raw_status: "completed",
        revenue_php: rev,
        completed_revenue_php: rev,
        pipeline_revenue_php: 0,
        quantity: ord,
        order_count_weight: ord,
        refund_or_void_php: refunds,
        cost_php: foodCostPct > 0 ? round2((rev * foodCostPct) / 100) : null,
      });
      continue;
    }

    const catSum = catEntries.reduce((s, [, v]) => s + num(v), 0);
    const scale = catSum > 0 ? rev / catSum : 0;
    const catRevs = catEntries.map(([, amount]) => round2(num(amount) * scale));
    const rawWeights = catEntries.map(([, amount]) => num(amount));
    const orderShares = allocateIntegersByWeight(ord, catSum > 0 ? rawWeights : catRevs);

    catEntries.forEach(([catName, rawAmount], idx) => {
      const catRev = catRevs[idx];
      const catOrders = orderShares[idx] ?? 0;
      const catRefund = catSum > 0 ? round2((refunds * num(rawAmount)) / catSum) : 0;
      rows.push({
        source_row_key: `food:daily:${dayStr}:${catName}`,
        org_slug: "the-hungry-moon",
        org_name: "The Hungry Moon",
        sector: "Culinary & Hospitality",
        accent_color: "#f97316",
        source_order_key: `food:daily:${dayStr}`,
        source_grain: "daily_rollup",
        sale_date: dayStr,
        category: catName.trim() || "Kitchen",
        sub_group: "Daily Rollup",
        item_name: `${catName.trim() || "Kitchen"} (Daily Rollup)`,
        sku_or_ref: catName.trim() || "Kitchen",
        customer_name: "Daily Guests",
        customer_segment: "Walk-in / Daily Rollup",
        customer_status: "Active",
        channel: "Daily Rollup",
        payment_method: "Mixed POS",
        status_group: "Completed",
        raw_status: "completed",
        revenue_php: catRev,
        completed_revenue_php: catRev,
        pipeline_revenue_php: 0,
        quantity: catOrders,
        order_count_weight: catOrders,
        refund_or_void_php: catRefund,
        cost_php: foodCostPct > 0 ? round2((catRev * foodCostPct) / 100) : null,
      });
    });
  }

  // 2. Unaggregated live hm_orders (days NOT already in hm_daily_stats + open kitchen pipeline)
  const CLOSED_INVALID = new Set(["cancelled", "rejected", "refunded", "voided"]);
  const OPEN_STATUSES = new Set(["received", "accepted", "preparing", "ready", "on_hold", "served"]);

  for (const row of raw.orders ?? []) {
    const o = row.data;
    if (!o) continue;
    const st = norm(o.status);
    const rawTs = o.createdAt ?? o.created_at ?? o.date ?? row.updated_at ?? null;
    const dayStr = resolveManilaDay(rawTs) ?? fallbackDate;
    const alreadyInDaily = statDates.has(dayStr);

    const statusGroup: OlapStagingRow["status_group"] | null = OPEN_STATUSES.has(st)
      ? "Active Pipeline"
      : CLOSED_INVALID.has(st)
      ? "Cancelled / Voided"
      : st === "completed"
      ? "Completed"
      : null;

    if (!statusGroup) continue;
    // Avoid double-counting completed/cancelled orders already rolled up in hm_daily_stats.
    if (alreadyInDaily && statusGroup !== "Active Pipeline") continue;

    const total = round2(num(o.total ?? o.amount));
    const channel = (o.visitType ?? "Dine-In").trim() || "Dine-In";
    const customerName = (o.customerName ?? o.name ?? o.customer ?? "Guest").trim() || "Guest";
    const items = o.items ?? [];

    if (items.length === 0) {
      rows.push({
        source_row_key: `food:ord:${row.id}`,
        org_slug: "the-hungry-moon",
        org_name: "The Hungry Moon",
        sector: "Culinary & Hospitality",
        accent_color: "#f97316",
        source_order_key: `food:ord:${row.id}`,
        source_grain: "line_item",
        sale_date: dayStr,
        category: (o.category ?? "Kitchen").trim() || "Kitchen",
        sub_group: "POS Order",
        item_name: o.orderNumber ?? row.id,
        sku_or_ref: "POS-ORDER",
        customer_name: customerName,
        customer_segment: "Restaurant Guest",
        customer_status: "Active",
        channel,
        payment_method: "POS",
        status_group: statusGroup,
        raw_status: o.status ?? "received",
        revenue_php: total,
        completed_revenue_php: statusGroup === "Completed" ? total : 0,
        pipeline_revenue_php: statusGroup === "Active Pipeline" ? total : 0,
        quantity: 1,
        order_count_weight: 0,
        refund_or_void_php: statusGroup === "Cancelled / Voided" ? total : 0,
        cost_php: null,
      });
      continue;
    }

    const rawItemSum = items.reduce(
      (sum, it) => sum + num(it.lineTotal ?? num(it.price) * Math.max(1, num(it.qty ?? it.quantity ?? 1))),
      0
    );
    const scale = rawItemSum > 0 ? total / rawItemSum : 0;

    items.forEach((it, idx) => {
      const name = (it.name ?? it.productName ?? "Menu Item").trim();
      const qty = Math.max(1, num(it.qty ?? it.quantity ?? 1));
      const base = num(it.lineTotal ?? num(it.price) * qty);
      const lineRev = round2(base * scale);
      const meta = productMeta.get(name.toLowerCase());
      const category = (it.category ?? meta?.category ?? o.category ?? "Kitchen").trim() || "Kitchen";

      rows.push({
        source_row_key: `food:ord:${row.id}:${idx}`,
        org_slug: "the-hungry-moon",
        org_name: "The Hungry Moon",
        sector: "Culinary & Hospitality",
        accent_color: "#f97316",
        source_order_key: `food:ord:${row.id}`,
        source_grain: "line_item",
        sale_date: dayStr,
        category,
        sub_group: meta?.station ?? "Kitchen",
        item_name: name,
        sku_or_ref: meta?.id || name,
        customer_name: customerName,
        customer_segment: "Restaurant Guest",
        customer_status: "Active",
        channel,
        payment_method: "POS",
        status_group: statusGroup,
        raw_status: o.status ?? "received",
        revenue_php: lineRev,
        completed_revenue_php: statusGroup === "Completed" ? lineRev : 0,
        pipeline_revenue_php: statusGroup === "Active Pipeline" ? lineRev : 0,
        quantity: qty,
        order_count_weight: 0,
        refund_or_void_php: statusGroup === "Cancelled / Voided" ? lineRev : 0,
        cost_php: null,
      });
    });
  }

  return rows;
}

export function normalizeSnapshotFallbackForOlap(
  orgSlug: string,
  orgName: string,
  sector: string,
  accentColor: string,
  snapshot: ToyotaLiveSnapshot
): OlapStagingRow[] {
  return (snapshot.monthlyRevenue ?? []).map((pt) => {
    const rev = round2(num(pt.revenue));
    const deals = Math.round(num(pt.deals));
    return {
      source_row_key: `snap:${orgSlug}:${pt.month}`,
      org_slug: orgSlug,
      org_name: orgName,
      sector,
      accent_color: accentColor,
      source_order_key: `snap:${orgSlug}:${pt.month}`,
      source_grain: "daily_rollup",
      sale_date: `${pt.month}-01`,
      category: "Snapshot Rollup",
      sub_group: "Cached Fallback",
      item_name: `${orgName} Monthly Rollup`,
      sku_or_ref: "SNAPSHOT-ROLLUP",
      customer_name: "Aggregated",
      customer_segment: "Cached Fallback",
      customer_status: "Active",
      channel: "Snapshot Fallback",
      payment_method: "Unspecified",
      status_group: "Completed",
      raw_status: "completed",
      revenue_php: rev,
      completed_revenue_php: rev,
      pipeline_revenue_php: 0,
      quantity: deals,
      order_count_weight: deals,
      refund_or_void_php: 0,
      cost_php: null,
    };
  });
}

// ============================================================================
// Pure Pivot Matrix & CSV/XLSX Export Helpers
// ============================================================================

export interface PivotMatrixRow {
  rowKey: string;
  labels: string[];
  isSubtotal: boolean;
  isGrandTotal: boolean;
  cells: Record<string, number | null>;
  metrics: Record<string, number | null>;
  pctOfTotal: number | null;
  runningTotal: number | null;
  growthPct: number | null;
}

export interface PivotMatrix {
  rowDims: OlapDimId[];
  colDims: OlapDimId[];
  measures: OlapMeasureId[];
  primaryMeasure: OlapMeasureId;
  colKeys: string[];
  rows: PivotMatrixRow[];
  colTotals: Record<string, number | null>;
  grandTotalRow: PivotMatrixRow | null;
  minCell: number;
  maxCell: number;
}

export function getOlapDimLabel(id: OlapDimId): string {
  return OLAP_DIMENSIONS.find((d) => d.id === id)?.label ?? id;
}

export function formatOlapMeasure(measureId: OlapMeasureId, value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  const meta = OLAP_MEASURES.find((m) => m.id === measureId);
  if (meta?.format === "php") return formatPhp(Number(value));
  return Math.round(Number(value)).toLocaleString("en-US");
}

export function buildPivotMatrix(result: OlapQueryResult): PivotMatrix {
  const rowDims = result.meta.row_dims ?? [];
  const colDims = result.meta.col_dims ?? [];
  const measures = result.meta.measures?.length ? result.meta.measures : ["completed_revenue_php"];
  const primaryMeasure = measures[0] as OlapMeasureId;

  const colKeySet = new Set<string>();
  const rowMap = new Map<string, PivotMatrixRow>();
  const colTotals: Record<string, number | null> = {};
  let grandTotalRow: PivotMatrixRow | null = null;
  let minCell = Number.POSITIVE_INFINITY;
  let maxCell = Number.NEGATIVE_INFINITY;

  const getDimLabel = (row: OlapRow, dim: OlapDimId) => {
    const val = row[dim];
    return val === null || val === undefined || val === "" ? "Subtotal" : String(val);
  };

  for (const row of result.rows ?? []) {
    const hasRowValues = rowDims.some((d) => row[d] !== null && row[d] !== undefined);
    const hasColValues = colDims.some((d) => row[d] !== null && row[d] !== undefined);
    const hasAllColValues = colDims.every((d) => row[d] !== null && row[d] !== undefined);

    if (row.is_grand_total) {
      const metrics: Record<string, number | null> = {};
      for (const m of measures) metrics[m] = row[m] == null ? null : Number(row[m]);
      grandTotalRow = {
        rowKey: "__GRAND_TOTAL__",
        labels: rowDims.map((_, idx) => (idx === 0 ? "Grand Total" : "")),
        isSubtotal: false,
        isGrandTotal: true,
        cells: {},
        metrics,
        pctOfTotal: row.pct_of_total == null ? null : Number(row.pct_of_total),
        runningTotal: null,
        growthPct: null,
      };
      continue;
    }

    // Skip partial column subtotals in multi-column CUBE mode (e.g., "Subtotal · 2022-Q1") to prevent garbled columns.
    if (colDims.length > 1 && hasColValues && !hasAllColValues) {
      continue;
    }

    // Skip cross-org partial-row subtotals in cross-tab CUBE mode (e.g., "Subtotal | SUV") that duplicate detail rows.
    if (
      colDims.length > 0 &&
      rowDims.length > 1 &&
      hasRowValues &&
      (row[rowDims[0]] === null || row[rowDims[0]] === undefined)
    ) {
      continue;
    }

    // Pure column subtotal row (no row dims set, only col dims set)
    if (colDims.length > 0 && !hasRowValues && hasColValues) {
      const colKey = colDims.map((d) => getDimLabel(row, d)).join(" · ");
      if (result.meta.top_n == null) colKeySet.add(colKey);
      colTotals[colKey] = row[primaryMeasure] == null ? null : Number(row[primaryMeasure]);
      continue;
    }

    const rowLabels = rowDims.map((d) => getDimLabel(row, d));
    // A cross-tab row total has col_dims = null while all row_dims are present; merge it with its detail cells.
    const rowIsSubtotal =
      colDims.length > 0
        ? rowDims.some((d) => row[d] === null || row[d] === undefined)
        : Boolean(row.is_subtotal);
    const rowKey = rowLabels.join("||") + (rowIsSubtotal ? "::sub" : "");
    let entry = rowMap.get(rowKey);
    if (!entry) {
      entry = {
        rowKey,
        labels: rowLabels,
        isSubtotal: rowIsSubtotal,
        isGrandTotal: false,
        cells: {},
        metrics: {},
        pctOfTotal: row.pct_of_total == null ? null : Number(row.pct_of_total),
        runningTotal: row.running_total == null ? null : Number(row.running_total),
        growthPct: row.growth_pct == null ? null : Number(row.growth_pct),
      };
      rowMap.set(rowKey, entry);
    }

    if (colDims.length > 0) {
      if (hasColValues) {
        const colKey = colDims.map((d) => getDimLabel(row, d)).join(" · ");
        colKeySet.add(colKey);
        const val = row[primaryMeasure] == null ? null : Number(row[primaryMeasure]);
        entry.cells[colKey] = val;
        if (val !== null && !entry.isSubtotal) {
          minCell = Math.min(minCell, val);
          maxCell = Math.max(maxCell, val);
        }
      } else {
        // Row total across all columns
        for (const m of measures) entry.metrics[m] = row[m] == null ? null : Number(row[m]);
        entry.pctOfTotal = row.pct_of_total == null ? entry.pctOfTotal : Number(row.pct_of_total);
      }
    } else {
      for (const m of measures) entry.metrics[m] = row[m] == null ? null : Number(row[m]);
      const pv = entry.metrics[primaryMeasure];
      if (pv !== null && !entry.isSubtotal) {
        minCell = Math.min(minCell, pv);
        maxCell = Math.max(maxCell, pv);
      }
    }
  }

  const colKeys = Array.from(colKeySet).sort((a, b) => a.localeCompare(b));
  const rows = Array.from(rowMap.values());
  const TIME_DIMS = new Set<OlapDimId>(["year", "quarter", "month", "week", "day", "weekday"]);
  const rowHasTimeDim = rowDims.some((d) => TIME_DIMS.has(d));
  const hasGroupSubtotals =
    rowDims.length > 1 && rows.some((r) => r.isSubtotal && r.labels[0] !== "Subtotal");
  const shouldGroupMultiRow =
    !rowHasTimeDim && rowDims.length > 1 && (colDims.length > 0 || hasGroupSubtotals);

  if (shouldGroupMultiRow) {
    const asc = typeof result.meta.top_n === "number" && result.meta.top_n < 0;
    const fallback = asc ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
    const valOf = (r: PivotMatrixRow) => r.metrics[primaryMeasure] ?? fallback;

    const subtotalScore = new Map<string, number>();
    const fallbackScore = new Map<string, number>();
    for (const r of rows) {
      const g = r.labels[0] ?? "";
      if (g === "Subtotal") continue;
      const v = valOf(r);
      if (r.isSubtotal && r.labels.slice(1).every((l) => l === "Subtotal")) {
        subtotalScore.set(g, v);
      } else {
        const prev = fallbackScore.get(g);
        fallbackScore.set(g, prev === undefined ? v : asc ? Math.min(prev, v) : Math.max(prev, v));
      }
    }
    const subDepth = (r: PivotMatrixRow) =>
      r.isSubtotal ? Math.max(1, r.labels.filter((l) => l === "Subtotal").length) : 0;

    rows.sort((a, b) => {
      const ga = a.labels[0] ?? "";
      const gb = b.labels[0] ?? "";
      const aIsCrossGroup = ga === "Subtotal";
      const bIsCrossGroup = gb === "Subtotal";
      if (aIsCrossGroup !== bIsCrossGroup) return aIsCrossGroup ? 1 : -1;
      if (ga !== gb) {
        const sa = subtotalScore.get(ga) ?? fallbackScore.get(ga) ?? fallback;
        const sb = subtotalScore.get(gb) ?? fallbackScore.get(gb) ?? fallback;
        if (sa !== sb) return asc ? sa - sb : sb - sa;
        return ga.localeCompare(gb);
      }
      const da = subDepth(a);
      const db = subDepth(b);
      if (da !== db) return da - db;
      const va = valOf(a);
      const vb = valOf(b);
      return asc ? va - vb : vb - va;
    });

    // Recompute Running Total sequentially down the grouped detail rows when additive.
    if (colDims.length === 0 && rows.some((r) => !r.isSubtotal && r.runningTotal !== null)) {
      let running = 0;
      for (const r of rows) {
        if (r.isSubtotal || r.isGrandTotal) continue;
        const v = r.metrics[primaryMeasure];
        if (v !== null && Number.isFinite(v)) {
          running = Math.round((running + v) * 100) / 100;
          r.runningTotal = running;
        }
      }
    }
  } else if (colDims.length > 0 && !rowHasTimeDim) {
    const asc = typeof result.meta.top_n === "number" && result.meta.top_n < 0;
    const fallback = asc ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
    const valOf = (r: PivotMatrixRow) => r.metrics[primaryMeasure] ?? fallback;
    rows.sort((a, b) => {
      if (a.isSubtotal !== b.isSubtotal) return a.isSubtotal ? 1 : -1;
      const va = valOf(a);
      const vb = valOf(b);
      return asc ? va - vb : vb - va;
    });
  }

  return {
    rowDims,
    colDims,
    measures: measures as OlapMeasureId[],
    primaryMeasure,
    colKeys,
    rows,
    colTotals,
    grandTotalRow,
    minCell: Number.isFinite(minCell) ? minCell : 0,
    maxCell: Number.isFinite(maxCell) ? maxCell : 0,
  };
}

export function pivotMatrixToAoa(matrix: PivotMatrix): (string | number)[][] {
  const measureLabel = (id: OlapMeasureId) => OLAP_MEASURES.find((m) => m.id === id)?.label ?? id;

  const isCrossTab = matrix.colKeys.length > 0;
  const headers: string[] = [
    ...matrix.rowDims.map(getOlapDimLabel),
    ...(isCrossTab
      ? [...matrix.colKeys, `Total (${measureLabel(matrix.primaryMeasure)})`, "% of Total"]
      : [...matrix.measures.map(measureLabel), "% of Total", "Running Total", "Growth %"]),
  ];

  const aoa: (string | number)[][] = [headers];
  const allRows = matrix.grandTotalRow ? [...matrix.rows, matrix.grandTotalRow] : matrix.rows;

  for (const r of allRows) {
    if (isCrossTab) {
      const colVals = matrix.colKeys.map((ck) =>
        r.isGrandTotal ? (matrix.colTotals[ck] ?? "") : (r.cells[ck] ?? "")
      );
      aoa.push([
        ...r.labels,
        ...colVals,
        r.metrics[matrix.primaryMeasure] ?? "",
        r.pctOfTotal ?? "",
      ]);
    } else {
      aoa.push([
        ...r.labels,
        ...matrix.measures.map((m) => r.metrics[m] ?? ""),
        r.pctOfTotal ?? "",
        r.runningTotal ?? "",
        r.growthPct ?? "",
      ]);
    }
  }
  return aoa;
}

function neutralizeSpreadsheetCell(v: string | number): string {
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  const s = String(v ?? "");
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export function aoaToCsv(aoa: (string | number)[][]): string {
  const escapeCell = (v: string | number) => {
    const s = neutralizeSpreadsheetCell(v);
    return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return aoa.map((row) => row.map(escapeCell).join(",")).join("\r\n");
}

export function aoaToExcelXml(aoa: (string | number)[][], sheetName = "GANA Sales Report"): string {
  const escXml = (s: string) =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const rowsXml = aoa
    .map((row) => {
      const cellsXml = row
        .map((cell) => {
          if (typeof cell === "number" && Number.isFinite(cell)) {
            return `<Cell><Data ss:Type="Number">${cell}</Data></Cell>`;
          }
          return `<Cell><Data ss:Type="String">${escXml(neutralizeSpreadsheetCell(cell))}</Data></Cell>`;
        })
        .join("");
      return `<Row>${cellsXml}</Row>`;
    })
    .join("");
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<?mso-application progid="Excel.Sheet"?>` +
    `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">` +
    `<Worksheet ss:Name="${escXml(sheetName)}"><Table>${rowsXml}</Table></Worksheet></Workbook>`
  );
}
