import { formatPhp, fmtRelativeAge, fmtShortDate, resolveYearMonth } from "./live-format.ts";
import type {
  ToyotaCategoryStat,
  ToyotaLiveSnapshot,
  ToyotaMonthlyPoint,
  ToyotaPipelineStage,
  ToyotaTopProduct,
} from "@/lib/toyota-metrics";
import type { ActivityLog, OrgKpi, OrgRecord, OrgSummaryPanel, Product } from "@/lib/types";

export interface HardwareCategoryRow {
  id: string;
  name: string;
  slug: string | null;
  is_active: boolean | null;
}

export interface HardwareProductRow {
  id: string;
  category_id: string | null;
  name: string;
  sku: string | null;
  brand: string | null;
  unit: string | null;
  price: number | null;
  cost_price: number | null;
  is_active: boolean | null;
  updated_at: string | null;
}

export interface HardwareInventoryRow {
  product_id: string;
  quantity_on_hand: number | null;
  reorder_level: number | null;
  updated_at: string | null;
}

export interface HardwareCustomerRow {
  id: string;
  full_name: string | null;
  company_name: string | null;
  status: string | null;
}

export interface HardwareOrderRow {
  id: string;
  order_number: string | null;
  customer_name: string | null;
  company_name: string | null;
  fulfillment: string | null;
  payment_method: string | null;
  status: string | null;
  total: number | null;
  created_at: string | null;
}

export interface HardwareOrderItemRow {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name: string | null;
  unit_price: number | null;
  quantity: number | null;
  line_total: number | null;
}

export interface HardwareTransactionRow {
  id: string;
  order_id: string | null;
  invoice_number: string | null;
  amount: number | null;
  payment_method: string | null;
  payment_status: string | null;
  created_at: string | null;
}

export interface HardwareMovementRow {
  id: string;
  product_id: string | null;
  movement_type: string | null;
  quantity_change: number | null;
  reference: string | null;
  notes: string | null;
  created_at: string | null;
}

export interface HardwareRawData {
  categories: HardwareCategoryRow[];
  products: HardwareProductRow[];
  inventory: HardwareInventoryRow[];
  customers: HardwareCustomerRow[];
  orders: HardwareOrderRow[];
  orderItems: HardwareOrderItemRow[];
  transactions: HardwareTransactionRow[];
  movements: HardwareMovementRow[];
}

export function computeHardwareSnapshot(
  raw: HardwareRawData,
  hardwareOrgId = "hardware-live",
  nowMs = Date.now()
): ToyotaLiveSnapshot {
  const categories = raw.categories ?? [];
  const rawProducts = raw.products ?? [];
  const inventory = raw.inventory ?? [];
  const customers = raw.customers ?? [];
  const orders = raw.orders ?? [];
  const orderItems = raw.orderItems ?? [];
  const transactions = raw.transactions ?? [];
  const movements = raw.movements ?? [];

  const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
  const sumOrders = (rows: HardwareOrderRow[]) =>
    rows.reduce((sum, r) => sum + Math.max(0, Number(r.total ?? 0) || 0), 0);

  const completedOrders = orders.filter((o) => norm(o.status) === "completed");
  const inProgressOrders = orders.filter((o) => {
    const st = norm(o.status);
    return st === "confirmed" || st === "processing" || st === "ready";
  });
  const pendingOrders = orders.filter((o) => norm(o.status) === "pending");
  const cancelledOrders = orders.filter((o) => norm(o.status) === "cancelled");

  const completedRevenue = sumOrders(completedOrders);
  const inProgressRevenue = sumOrders(inProgressOrders);
  const pendingRevenue = sumOrders(pendingOrders);
  const cancelledRevenue = sumOrders(cancelledOrders);

  const totalOrdersCount = orders.length;
  const closedDealsCount = completedOrders.length;
  const avgDealValue = closedDealsCount > 0 ? Math.round(completedRevenue / closedDealsCount) : 0;
  const closeRatePct =
    totalOrdersCount > 0 ? Math.round((closedDealsCount / totalOrdersCount) * 100) : 0;
  const openPipelineCount = pendingOrders.length + inProgressOrders.length;
  const openPipelineAmount = pendingRevenue + inProgressRevenue;

  const paidTransactions = transactions.filter((t) => norm(t.payment_status) === "paid");
  const paidRevenue = paidTransactions.reduce(
    (sum, t) => sum + Math.max(0, Number(t.amount ?? 0) || 0),
    0
  );

  const catNameById = new Map(categories.map((c) => [c.id, c.name]));
  const invByProdId = new Map(inventory.map((i) => [i.product_id, i]));
  const prodById = new Map(rawProducts.map((p) => [p.id, p]));

  let totalUnits = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  for (const prod of rawProducts) {
    const inv = invByProdId.get(prod.id);
    const qty = Math.max(0, Number(inv?.quantity_on_hand ?? 0) || 0);
    const reorder = Math.max(0, Number(inv?.reorder_level ?? 0) || 0);
    totalUnits += qty;
    if (qty <= 0) outOfStockCount += 1;
    else if (qty <= reorder) lowStockCount += 1;
  }
  const healthySkus = Math.max(0, rawProducts.length - lowStockCount - outOfStockCount);
  const healthyPct =
    rawProducts.length > 0 ? Math.round((healthySkus / rawProducts.length) * 100) : 0;

  const kpis: OrgKpi[] = [
    {
      label: "Total revenue",
      value: formatPhp(completedRevenue),
      detail: `${closedDealsCount} completed orders`,
      icon: "boxes",
    },
    {
      label: "Avg order value",
      value: formatPhp(avgDealValue),
      detail: `${closeRatePct}% completed across ${totalOrdersCount} orders`,
      icon: "gauge",
    },
    {
      label: "Stock status",
      value: `${healthyPct}% in stock`,
      detail: `${Math.round(totalUnits).toLocaleString("en-US")} units · ${lowStockCount} low stock`,
      icon: "warehouse",
    },
    {
      label: "Pending orders",
      value: `${openPipelineCount} active`,
      detail: `${pendingOrders.length} pending · ${inProgressOrders.length} confirmed/ready`,
      icon: "shield-check",
    },
  ];

  const sharePct = (count: number) =>
    totalOrdersCount > 0 ? Math.round((count / totalOrdersCount) * 100) : 0;

  const stages: ToyotaPipelineStage[] = [
    {
      id: "hw-stage-completed",
      organization_id: hardwareOrgId,
      stage_name: "Completed",
      count: completedOrders.length,
      color: "#32d583",
      sort_order: 1,
      detail: `${sharePct(completedOrders.length)}% · ${formatPhp(completedRevenue)}`,
    },
    {
      id: "hw-stage-progress",
      organization_id: hardwareOrgId,
      stage_name: "Confirmed / Ready",
      count: inProgressOrders.length,
      color: "#60a5fa",
      sort_order: 2,
      detail: `${sharePct(inProgressOrders.length)}% · ${formatPhp(inProgressRevenue)}`,
    },
    {
      id: "hw-stage-pending",
      organization_id: hardwareOrgId,
      stage_name: "Pending",
      count: pendingOrders.length,
      color: "#f5a524",
      sort_order: 3,
      detail: `${sharePct(pendingOrders.length)}% · ${formatPhp(pendingRevenue)}`,
    },
    {
      id: "hw-stage-cancelled",
      organization_id: hardwareOrgId,
      stage_name: "Cancelled",
      count: cancelledOrders.length,
      color: "#91a0b7",
      sort_order: 4,
      detail: `${sharePct(cancelledOrders.length)}% · ${formatPhp(cancelledRevenue)}`,
    },
  ];

  const recentOrderRecords: OrgRecord[] = orders.slice(0, 6).map((o, idx) => ({
    id: `hw-order-${o.id}`,
    organization_id: hardwareOrgId,
    reference_code: o.order_number ?? `ORD-${idx + 1}`,
    customer_name: o.company_name || o.customer_name || "Customer",
    item_label: `${o.fulfillment ?? "Pickup"} · ${o.payment_method ?? "Cash"}`,
    owner_or_metric: formatPhp(Number(o.total ?? 0) || 0),
    status: o.status ? o.status.charAt(0).toUpperCase() + o.status.slice(1) : "Pending",
    sort_order: idx,
    created_at: o.created_at ?? new Date(nowMs).toISOString(),
  }));

  const recentMovementRecords: OrgRecord[] = movements.slice(0, 3).map((m, idx) => {
    const prod = m.product_id ? prodById.get(m.product_id) : undefined;
    const delta = Number(m.quantity_change ?? 0) || 0;
    return {
      id: `hw-move-${m.id}`,
      organization_id: hardwareOrgId,
      reference_code: m.reference || "STOCK-MOVE",
      customer_name: m.movement_type ? m.movement_type.toUpperCase() : "STOCK",
      item_label: prod?.name ?? m.notes ?? "Inventory adjustment",
      owner_or_metric: `${delta >= 0 ? "+" : ""}${delta}`,
      status: "Recorded",
      sort_order: 100 + idx,
      created_at: m.created_at ?? new Date(nowMs).toISOString(),
    };
  });

  const products: Product[] = rawProducts.map((p) => {
    const inv = invByProdId.get(p.id);
    const qty = Math.max(0, Number(inv?.quantity_on_hand ?? 0) || 0);
    const reorder = Math.max(0, Number(inv?.reorder_level ?? 0) || 0);
    const unit = (p.unit ?? "pc").trim() || "pc";
    const pluralUnit = qty === 1 || unit.endsWith("s") ? unit : `${unit}s`;
    const availability =
      qty <= 0
        ? "Out of stock"
        : `${qty.toLocaleString("en-US")} ${pluralUnit}${qty <= reorder ? " (Low)" : ""}`;
    const displayName =
      p.brand && !p.name.toLowerCase().includes(p.brand.toLowerCase())
        ? `${p.brand} ${p.name}`
        : p.name;

    const price = Number(p.price ?? 0) || 0;
    return {
      id: `hw-prod-${p.id}`,
      source_key: `hw-prod-${p.id}`,
      organization_id: hardwareOrgId,
      name: displayName,
      category: (p.category_id && catNameById.get(p.category_id)) || "Hardware",
      unit_price_label: price > 0 ? `${formatPhp(price)} / ${unit}` : "Price TBD",
      availability,
      updated_label: fmtShortDate(inv?.updated_at ?? p.updated_at),
      created_at: p.updated_at ?? new Date(nowMs).toISOString(),
      isLive: true,
      sku_or_ref: p.sku?.trim() || null,
      unit_price_php: price > 0 ? price : null,
      stock_quantity: qty,
      organizations: { name: "Hardware Services", slug: "hardware-services" },
    };
  });

  // Central analytics: monthly revenue from completed orders + order-total-reconciled sold items/categories
  const monthAgg = new Map<string, { revenue: number; deals: number }>();
  const completedOrderIds = new Set<string>();
  for (const o of completedOrders) {
    completedOrderIds.add(o.id);
    const ym = resolveYearMonth(o.created_at);
    if (ym) {
      const curr = monthAgg.get(ym) ?? { revenue: 0, deals: 0 };
      curr.revenue += Math.max(0, Number(o.total ?? 0) || 0);
      curr.deals += 1;
      monthAgg.set(ym, curr);
    }
  }

  const itemsByOrderId = new Map<string, HardwareOrderItemRow[]>();
  for (const item of orderItems) {
    if (!completedOrderIds.has(item.order_id)) continue;
    const list = itemsByOrderId.get(item.order_id);
    if (list) list.push(item);
    else itemsByOrderId.set(item.order_id, [item]);
  }

  const productAgg = new Map<string, ToyotaTopProduct>();
  const categoryAgg = new Map<string, ToyotaCategoryStat>();
  for (const o of completedOrders) {
    const orderTotal = Math.max(0, Number(o.total ?? 0) || 0);
    const items = itemsByOrderId.get(o.id) ?? [];
    if (items.length === 0) {
      if (orderTotal > 0) {
        const currCat = categoryAgg.get("Hardware") ?? { category: "Hardware", units: 0, revenue: 0 };
        currCat.units += 1;
        currCat.revenue = Math.round((currCat.revenue + orderTotal) * 100) / 100;
        categoryAgg.set("Hardware", currCat);
      }
      continue;
    }

    const rawLineSum = items.reduce((sum, item) => {
      const units = Math.max(1, Number(item.quantity ?? 1) || 1);
      const lineRev = Math.max(
        0,
        Number(item.line_total ?? (Number(item.unit_price ?? 0) || 0) * units) || 0
      );
      return sum + lineRev;
    }, 0);
    const scale = rawLineSum > 0 ? orderTotal / rawLineSum : 0;

    for (const item of items) {
      const prod = item.product_id ? prodById.get(item.product_id) : undefined;
      const category = (prod?.category_id && catNameById.get(prod.category_id)) || "Hardware";
      const name = (item.product_name ?? prod?.name ?? "Hardware item").trim();
      const units = Math.max(1, Number(item.quantity ?? 1) || 1);
      const rawLineRev = Math.max(
        0,
        Number(item.line_total ?? (Number(item.unit_price ?? 0) || 0) * units) || 0
      );
      const revenue =
        rawLineSum > 0
          ? Math.round(rawLineRev * scale * 100) / 100
          : Math.round((orderTotal / items.length) * 100) / 100;

      const currProd = productAgg.get(name) ?? {
        name,
        category,
        units: 0,
        revenue: 0,
        orgName: "Hardware Services",
      };
      currProd.units += units;
      currProd.revenue = Math.round((currProd.revenue + revenue) * 100) / 100;
      productAgg.set(name, currProd);

      const currCat = categoryAgg.get(category) ?? { category, units: 0, revenue: 0 };
      currCat.units += units;
      currCat.revenue = Math.round((currCat.revenue + revenue) * 100) / 100;
      categoryAgg.set(category, currCat);
    }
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
    .sort((a, b) => b.revenue - a.revenue || b.units - a.units)
    .slice(0, 8);

  const categoryMix: ToyotaCategoryStat[] = Array.from(categoryAgg.values()).sort(
    (a, b) => b.revenue - a.revenue || b.units - a.units
  );

  const orderActivities: ActivityLog[] = orders.slice(0, 3).map((o) => ({
    id: `hw-act-ord-${o.id}`,
    organization_id: hardwareOrgId,
    message: `Hardware Services: ${o.order_number ?? "Order"} (${o.status ?? "pending"}) · ${formatPhp(Number(o.total ?? 0) || 0)}`,
    indicator_color: "#60a5fa",
    time_label: fmtRelativeAge(o.created_at, nowMs),
    created_at: o.created_at ?? new Date(nowMs).toISOString(),
  }));

  const moveActivities: ActivityLog[] = movements.slice(0, 2).map((m) => {
    const prod = m.product_id ? prodById.get(m.product_id) : undefined;
    const delta = Number(m.quantity_change ?? 0) || 0;
    return {
      id: `hw-act-mov-${m.id}`,
      organization_id: hardwareOrgId,
      message: `Hardware Services: ${m.movement_type ?? "Stock"} ${delta >= 0 ? "+" : ""}${delta} (${prod?.name ?? "SKU"})`,
      indicator_color: "#32d583",
      time_label: fmtRelativeAge(m.created_at, nowMs),
      created_at: m.created_at ?? new Date(nowMs).toISOString(),
    };
  });

  const activities = [...orderActivities, ...moveActivities]
    .sort((a, b) => (Date.parse(b.created_at ?? "") || 0) - (Date.parse(a.created_at ?? "") || 0))
    .slice(0, 5);

  const summaryPanels: OrgSummaryPanel[] = [
    {
      title: "Stock summary",
      body: `${Math.round(totalUnits).toLocaleString("en-US")} total units across ${rawProducts.length} products • ${healthySkus} in stock • ${lowStockCount} low stock • ${outOfStockCount} out of stock.`,
    },
    {
      title: "Customers & payments",
      body: `${customers.length} customers • Pending orders ${formatPhp(openPipelineAmount)} (${openPipelineCount} active) • ${paidTransactions.length} paid invoices (${formatPhp(paidRevenue)}).`,
    },
  ];

  return {
    revenueCents: Math.round(completedRevenue * 100),
    completedRevenue,
    avgDealValue,
    closeRatePct,
    totalSalesCount: totalOrdersCount,
    closedDealsCount,
    openPipelineAmount,
    openPipelineCount,
    customersCount: customers.length,
    totalUnits,
    readyUnits: healthySkus,
    reservedUnits: lowStockCount + outOfStockCount,
    reservedPct: healthyPct,
    lowStockCount,
    kpis,
    tableTitle: "Recent orders & stock",
    tableColumns: ["Order / Ref", "Customer / Type", "Details", "Amount / Qty", "Status"],
    records: [...recentOrderRecords, ...recentMovementRecords],
    stages,
    summaryPanels,
    products,
    activities,
    monthlyRevenue,
    topProducts,
    categoryMix,
  };
}
