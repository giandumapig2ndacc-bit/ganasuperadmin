import assert from "node:assert/strict";
import test from "node:test";
import { computeCentralDashboardData, parsePricePhp } from "./dashboard-analytics.ts";
import {
  createExternalRealtimeSubscriber,
  createExternalSupabaseConnector,
  createFetchWithTimeout,
} from "./external-supabase.ts";
import { computeFoodSnapshot } from "./food-metrics.ts";
import { computeHardwareSnapshot } from "./hardware-metrics.ts";
import { resolveYearMonth } from "./live-format.ts";
import {
  aoaToCsv,
  aoaToExcelXml,
  buildPivotMatrix,
  getValidCompareModes,
  normalizeFoodForOlap,
  normalizeHardwareForOlap,
  normalizeSnapshotFallbackForOlap,
  normalizeToyotaForOlap,
  pivotMatrixToAoa,
  reconcileStatusMeasures,
} from "./olap-etl.ts";
import {
  authorizeSuperAdminCheck,
  getLiveFeedMeta,
  isSuperAdminUser,
  isValidSlug,
  parseCreateOrgInput,
  readOnlyErrorForSlug,
  resolveRouteRedirect,
  slugify,
} from "./routing.ts";
import { resolveFastSnapshot, saveDbSnapshot, syncOrgProducts } from "./snapshot-cache.ts";
import {
  computeToyotaSnapshot,
  createToyotaBroadcastHub,
  fetchPagedRows,
  mergeLiveUpdate,
} from "./toyota-metrics.ts";
import { formatPhp, formatRevenueCompact } from "./types.ts";

test("formatRevenueCompact and formatPhp match PHP currency formatting", () => {
  assert.equal(formatRevenueCompact(382400000), "₱3.82M");
  assert.equal(formatRevenueCompact(172000000), "₱1.72M");
  assert.equal(formatRevenueCompact(124000000), "₱1.24M");
  assert.equal(formatRevenueCompact(86400000), "₱864K");
  assert.equal(formatRevenueCompact(50000), "₱500");
  assert.equal(formatPhp(154176000), "₱154,176,000");
});

test("slugify and isValidSlug validate organization slugs", () => {
  assert.equal(slugify("Food Manufacturing"), "food-manufacturing");
  assert.equal(slugify("  Hardware & Services! "), "hardware-services");
  assert.equal(isValidSlug("food-manufacturing"), true);
  assert.equal(isValidSlug("../dashboard"), false);
  assert.equal(isValidSlug(""), false);
});

test("resolveRouteRedirect enforces Super Admin-only boundaries without redirect loops", () => {
  assert.equal(resolveRouteRedirect({ pathname: "/", isAuthenticated: false }), "/login");
  assert.equal(resolveRouteRedirect({ pathname: "/dashboard", isAuthenticated: false }), "/login");
  assert.equal(resolveRouteRedirect({ pathname: "/login", isAuthenticated: false }), null);
  assert.equal(
    resolveRouteRedirect({ pathname: "/login", isAuthenticated: true, role: "super_admin" }),
    "/dashboard"
  );
  assert.equal(
    resolveRouteRedirect({ pathname: "/", isAuthenticated: true, role: "super_admin" }),
    "/dashboard"
  );
  assert.equal(
    resolveRouteRedirect({ pathname: "/dashboard", isAuthenticated: true, role: "super_admin" }),
    null
  );
  // Non-super-admin sessions are always blocked from workspace routes and must not loop on /login
  assert.equal(
    resolveRouteRedirect({ pathname: "/login", isAuthenticated: true, role: "org_admin" }),
    null
  );
  assert.equal(
    resolveRouteRedirect({ pathname: "/dashboard", isAuthenticated: true, role: "org_admin" }),
    "/login"
  );
  assert.equal(
    resolveRouteRedirect({ pathname: "/orgs/food-manufacturing", isAuthenticated: true, role: "org_admin" }),
    "/login"
  );
});

test("parseCreateOrgInput validates fields, clamps negatives, and falls back unknown icon", () => {
  const missing = new FormData();
  missing.set("name", "Acme");
  assert.equal(parseCreateOrgInput(missing).ok, false);

  const badIcon = new FormData();
  badIcon.set("name", "Acme Logistics");
  badIcon.set("tagline", "Cold chain");
  badIcon.set("icon_key", "toString");
  badIcon.set("admin_name", "Elena Cruz");
  badIcon.set("admin_email", "elena@acme.io");
  badIcon.set("revenue_dollars", "-100");
  badIcon.set("customers_count", "25");
  badIcon.set("closed_deals_count", "4");

  const parsed = parseCreateOrgInput(badIcon);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.slug, "acme-logistics");
    assert.equal(parsed.data.iconKey, "building");
    assert.equal(parsed.data.accentColor, "#32d583");
    assert.equal(parsed.data.revenueCents, 0);
  }
});

test("computeToyotaSnapshot aggregates KPIs, pipeline, units, and live products", () => {
  const nowMs = Date.parse("2026-12-11T12:00:00Z");
  const snap = computeToyotaSnapshot(
    {
      vehicles: [
        {
          id: "v1",
          model: "Fortuner",
          year: 2026,
          stock_no: "STK-01",
          category: "SUV",
          status: "Available",
          price: 2100000,
          updated_at: "2026-12-10T08:00:00Z",
        },
        {
          id: "v2",
          model: "Vios",
          year: 2026,
          stock_no: "STK-02",
          category: "Sedan",
          status: "Available",
          price: 950000,
          updated_at: "2026-12-10T08:00:00Z",
        },
      ],
      units: [
        { id: "u1", model: "Fortuner", year: 2026, available: 4, reserved: 2, status: "Available", updated_at: null },
        { id: "u2", model: "Vios", year: 2026, available: 1, reserved: 0, status: "Low Stock", updated_at: null },
      ],
      customers: [
        { id: "c1", status: "Active" },
        { id: "c2", status: "New" },
        { id: "c3", status: "Follow-up" },
      ],
      sales: [
        { id: "s1", reference: "SAL-01", customer_name: "Ana", vehicle_name: "Fortuner", sale_date: "2026-12-10", status: "Completed", amount: 2100000 },
        { id: "s2", reference: "SAL-02", customer_name: "Ben", vehicle_name: "Vios", sale_date: "2026-12-10", status: "Completed", amount: 900000 },
        { id: "s3", reference: "SAL-03", customer_name: "Cyd", vehicle_name: "Hilux", sale_date: "2026-12-11", status: "Processing", amount: 1500000 },
        { id: "s4", reference: "SAL-04", customer_name: "Dan", vehicle_name: "Wigo", sale_date: "2026-12-11", status: "Pending", amount: 650000 },
      ],
      testDrives: [
        { id: "t1", customer_name: "Eva", vehicle_name: "Fortuner", preferred_date: "2026-12-12", advisor_name: "Rico", status: "Confirmed" },
        { id: "t2", customer_name: "Faye", vehicle_name: "Vios", preferred_date: "2026-12-09", advisor_name: "Rico", status: "Completed" },
      ],
      inquiries: [{ id: "i1", category: "Service", status: "Completed" }],
      activityLog: [
        { id: "a1", action: "Closed sale SAL-01", actor_name: "Rico", area: "Sales", created_at: "2026-12-11T11:45:00Z", status: "ok" },
      ],
    },
    "org-toyota",
    nowMs
  );

  assert.equal(snap.completedRevenue, 3000000);
  assert.equal(snap.revenueCents, 300000000);
  assert.equal(snap.avgDealValue, 1500000);
  assert.equal(snap.closeRatePct, 50);
  assert.equal(snap.closedDealsCount, 2);
  assert.equal(snap.openPipelineCount, 2);
  assert.equal(snap.openPipelineAmount, 2150000);
  assert.equal(snap.customersCount, 3);
  assert.equal(snap.totalUnits, 7);
  assert.equal(snap.readyUnits, 5);
  assert.equal(snap.reservedUnits, 2);
  assert.equal(snap.reservedPct, 29);
  assert.equal(snap.lowStockCount, 1);
  assert.equal(snap.activeTestDrives, 1);
  assert.equal(snap.stages[0].detail, "50% · ₱3,000,000");
  assert.equal(snap.products.length, 2);
  assert.equal(snap.products[0].availability, "4 units");
  assert.equal(snap.products[0].isLive, true);
  assert.equal(snap.products[1].availability, "1 unit");
  assert.equal(snap.activities[0].time_label, "15m");
  assert.equal(snap.monthlyRevenue.length, 1);
  assert.equal(snap.monthlyRevenue[0].month, "2026-12");
  assert.equal(snap.monthlyRevenue[0].deals, 2);
  assert.equal(snap.monthlyRevenue[0].revenue, 3000000);
  assert.equal(snap.topProducts[0].name, "Fortuner");
  assert.equal(snap.categoryMix[0].category, "SUV");
});

test("computeToyotaSnapshot handles empty tables without NaN or division by zero", () => {
  const snap = computeToyotaSnapshot(
    { vehicles: [], units: [], customers: [], sales: [], testDrives: [], inquiries: [], activityLog: [] },
    "org-toyota",
    Date.parse("2026-12-11T12:00:00Z")
  );
  assert.equal(snap.completedRevenue, 0);
  assert.equal(snap.avgDealValue, 0);
  assert.equal(snap.closeRatePct, 0);
  assert.equal(snap.reservedPct, 0);
  assert.equal(snap.records.length, 0);
  assert.equal(snap.products.length, 0);
  assert.equal(snap.monthlyRevenue.length, 0);
  assert.equal(snap.topProducts.length, 0);
});

test("computeCentralDashboardData scopes KPIs, donut percentages, and periods cleanly", () => {
  assert.equal(parsePricePhp("From ₱8,500 / order"), 8500);
  assert.equal(parsePricePhp("Inquire"), 0);

  const orgs = [
    {
      id: "o1",
      slug: "food-manufacturing",
      name: "Food Manufacturing",
      tagline: "Food",
      icon_key: "factory",
      accent_color: "#f97316",
      status: "ACTIVE",
      admin_name: "Maya",
      admin_email: "maya@foodmfg.com",
      revenue_cents: 100_000_000,
      customers_count: 20,
      closed_deals_count: 10,
      dashboard_title: "",
      dashboard_subtitle: "",
      table_title: "",
      table_columns: [],
      kpis: [],
      summary_panels: [],
      created_at: "2026-01-01",
    },
    {
      id: "o2",
      slug: "toyota-dealership",
      name: "Toyota Dealership",
      tagline: "Auto",
      icon_key: "car",
      accent_color: "#f5a524",
      status: "ACTIVE",
      admin_name: "Priya",
      admin_email: "priya@toyotadealer.com",
      revenue_cents: 50_000_000,
      customers_count: 5,
      closed_deals_count: 2,
      dashboard_title: "",
      dashboard_subtitle: "",
      table_title: "",
      table_columns: [],
      kpis: [],
      summary_panels: [],
      created_at: "2026-01-01",
    },
  ];

  const localProducts = [
    {
      id: "p1",
      organization_id: "o1",
      name: "Flour Blend",
      category: "Ingredients",
      unit_price_label: "₱2,500 / bag",
      availability: "In stock",
      updated_label: "Dec 1",
      created_at: "2026-12-01",
    },
  ];

  const toyotaSnap = computeToyotaSnapshot(
    {
      vehicles: [
        { id: "v1", model: "Fortuner", year: 2026, stock_no: "S1", category: "SUV", status: "Available", price: 2000000, updated_at: null },
      ],
      units: [],
      customers: [{ id: "c1", status: "Active" }, { id: "c2", status: "Active" }],
      sales: [
        { id: "s1", reference: "R1", customer_name: "A", vehicle_name: "Fortuner", sale_date: "2026-01-10", status: "Completed", amount: 1000000 },
        { id: "s2", reference: "R2", customer_name: "B", vehicle_name: "Fortuner", sale_date: "2026-06-10", status: "Completed", amount: 1000000 },
        { id: "s3", reference: "R3", customer_name: "C", vehicle_name: "Fortuner", sale_date: "2026-07-10", status: "Completed", amount: 1000000 },
        { id: "s4", reference: "R4", customer_name: "D", vehicle_name: "Fortuner", sale_date: "2026-08-10", status: "Completed", amount: 1000000 },
        { id: "s5", reference: "R5", customer_name: "E", vehicle_name: "Fortuner", sale_date: "2026-09-10", status: "Completed", amount: 1000000 },
        { id: "s6", reference: "R6", customer_name: "F", vehicle_name: "Fortuner", sale_date: "2026-10-10", status: "Completed", amount: 1000000 },
        { id: "s7", reference: "R7", customer_name: "G", vehicle_name: "Fortuner", sale_date: "2026-11-10", status: "Completed", amount: 2000000 },
      ],
      testDrives: [],
      inquiries: [],
      activityLog: [],
    },
    "o2",
    Date.parse("2026-12-11T12:00:00Z")
  );

  const allSixMonths = computeCentralDashboardData({
    organizations: orgs,
    localProducts,
    toyotaLive: { connected: true, fetchedAt: "", adminUrl: "", snapshot: toyotaSnap },
    selectedOrgSlug: "ALL",
    period: "6m",
  });

  assert.equal(allSixMonths.groupRevenueCents, 900_000_000);
  assert.equal(allSixMonths.closedDeals, 17);
  assert.equal(allSixMonths.monthlySeries.length, 6);
  assert.equal(allSixMonths.monthlySeries[0].month, "2026-06");
  assert.equal(allSixMonths.highlights.leadingOrg?.slug, "toyota-dealership");

  const foodOnly = computeCentralDashboardData({
    organizations: orgs,
    localProducts,
    toyotaLive: { connected: true, fetchedAt: "", adminUrl: "", snapshot: toyotaSnap },
    selectedOrgSlug: "food-manufacturing",
    period: "all",
  });

  assert.equal(foodOnly.groupRevenueCents, 100_000_000);
  assert.equal(foodOnly.avgDealCents, 10_000_000);
  assert.equal(foodOnly.monthlySeries.length, 0);
  assert.equal(foodOnly.topItems.length, 1);
  assert.equal(foodOnly.topItems[0].name, "Flour Blend");
  assert.equal(foodOnly.topItems[0].isCatalogOnly, true);
  assert.equal(foodOnly.orgContribution.length, 2);
});

test("createToyotaBroadcastHub shares upstream channel, coalesces burst changes, and cleans up", async () => {
  let upstreamStarts = 0;
  let upstreamStops = 0;
  let fetches = 0;
  let emitChange = () => {};
  let emitStatus = () => {};

  const hub = createToyotaBroadcastHub({
    debounceMs: 20,
    startUpstream: (onChange, onStatus) => {
      upstreamStarts += 1;
      emitChange = onChange;
      emitStatus = onStatus;
      onStatus("live");
      return () => {
        upstreamStops += 1;
      };
    },
    fetchSnapshot: async () => {
      fetches += 1;
      return {
        connected: true,
        fetchedAt: "2026-12-12T00:00:00Z",
        adminUrl: "https://toyotaadealershipadmin.vercel.app",
        snapshot: null,
      };
    },
  });

  const eventsA = [];
  const eventsB = [];
  const unsubA = hub.subscribe((ev) => eventsA.push(ev));
  const unsubB = hub.subscribe((ev) => eventsB.push(ev));

  assert.equal(upstreamStarts, 1);
  assert.equal(hub.listenerCount(), 2);

  emitStatus("live");
  emitChange();
  emitChange();
  emitChange();

  await new Promise((r) => setTimeout(r, 60));

  assert.equal(fetches, 1);
  assert.ok(eventsA.some((e) => e.type === "snapshot"));
  assert.ok(eventsB.some((e) => e.type === "snapshot"));

  unsubA();
  assert.equal(upstreamStops, 0);
  unsubB();
  assert.equal(upstreamStops, 1);
  assert.equal(hub.listenerCount(), 0);
});

test("fetchPagedRows collects multiple pages, stops on short batch, and propagates errors", async () => {
  const pages = [[1, 2], [3, 4], [5]];
  const res = await fetchPagedRows(
    async (from) => ({ data: pages[from / 2] ?? [], error: null }),
    2,
    10
  );
  assert.deepEqual(res.data, [1, 2, 3, 4, 5]);
  assert.equal(res.error, null);

  const errRes = await fetchPagedRows(
    async (from) =>
      from === 0 ? { data: [1, 2], error: null } : { data: null, error: { message: "boom", code: "500" } },
    2,
    10
  );
  assert.equal(errRes.data, null);
  assert.equal(errRes.error?.message, "boom");
});

test("computeHardwareSnapshot aggregates Iron Stock orders, inventory health, items, and empty state", () => {
  const nowMs = Date.parse("2026-12-12T12:00:00Z");
  const snap = computeHardwareSnapshot(
    {
      categories: [
        { id: "c1", name: "Power Tools", slug: "power-tools", is_active: true },
        { id: "c2", name: "Plumbing", slug: "plumbing", is_active: true },
      ],
      products: [
        {
          id: "p1",
          category_id: "c1",
          name: "Cordless Drill",
          sku: "DRL-01",
          brand: "Makita",
          unit: "pc",
          price: 4500,
          cost_price: 3000,
          is_active: true,
          updated_at: "2026-12-10T08:00:00Z",
        },
        {
          id: "p2",
          category_id: "c2",
          name: "PVC Pipe",
          sku: "PVC-02",
          brand: "Neltex",
          unit: "length",
          price: 350,
          cost_price: 200,
          is_active: true,
          updated_at: "2026-12-10T08:00:00Z",
        },
      ],
      inventory: [
        { product_id: "p1", quantity_on_hand: 25, reorder_level: 5, updated_at: "2026-12-10T08:00:00Z" },
        { product_id: "p2", quantity_on_hand: 3, reorder_level: 10, updated_at: "2026-12-10T08:00:00Z" },
      ],
      customers: [
        { id: "cu1", full_name: "Ana", company_name: "BuildCo", status: "active" },
        { id: "cu2", full_name: "Ben", company_name: null, status: "inactive" },
      ],
      orders: [
        {
          id: "o1",
          order_number: "ORD-1001",
          customer_name: "Ana",
          company_name: "BuildCo",
          fulfillment: "delivery",
          payment_method: "gcash",
          status: "completed",
          total: 9000,
          created_at: "2026-12-11T09:00:00Z",
        },
        {
          id: "o2",
          order_number: "ORD-1002",
          customer_name: "Ben",
          company_name: null,
          fulfillment: "pickup",
          payment_method: "cash",
          status: "pending",
          total: 1400,
          created_at: "2026-12-12T09:00:00Z",
        },
        {
          id: "o3",
          order_number: "ORD-1003",
          customer_name: "Cyd",
          company_name: null,
          fulfillment: "pickup",
          payment_method: "cash",
          status: "cancelled",
          total: 700,
          created_at: "2026-12-12T10:00:00Z",
        },
      ],
      orderItems: [
        {
          id: "oi1",
          order_id: "o1",
          product_id: "p1",
          product_name: "Cordless Drill",
          unit_price: 4500,
          quantity: 2,
          line_total: 9000,
        },
        {
          id: "oi2",
          order_id: "o2",
          product_id: "p2",
          product_name: "PVC Pipe",
          unit_price: 350,
          quantity: 4,
          line_total: 1400,
        },
      ],
      transactions: [
        {
          id: "tx1",
          order_id: "o1",
          invoice_number: "INV-01",
          amount: 9000,
          payment_method: "gcash",
          payment_status: "paid",
          created_at: "2026-12-11T09:05:00Z",
        },
      ],
      movements: [
        {
          id: "m1",
          product_id: "p1",
          movement_type: "sale",
          quantity_change: -2,
          reference: "ORD-1001",
          notes: "Sold",
          created_at: "2026-12-12T11:30:00Z",
        },
      ],
    },
    "org-hw",
    nowMs
  );

  assert.equal(snap.completedRevenue, 9000);
  assert.equal(snap.revenueCents, 900_000);
  assert.equal(snap.closedDealsCount, 1);
  assert.equal(snap.avgDealValue, 9000);
  assert.equal(snap.closeRatePct, 33);
  assert.equal(snap.openPipelineCount, 1);
  assert.equal(snap.openPipelineAmount, 1400);
  assert.equal(snap.customersCount, 2);
  assert.equal(snap.lowStockCount, 1);
  assert.equal(snap.products.length, 2);
  assert.equal(snap.products[0].isLive, true);
  assert.equal(snap.monthlyRevenue.length, 1);
  assert.equal(snap.monthlyRevenue[0].month, "2026-12");
  assert.equal(snap.topProducts[0].name, "Cordless Drill");
  assert.equal(snap.categoryMix[0].category, "Power Tools");

  const empty = computeHardwareSnapshot(
    {
      categories: [],
      products: [],
      inventory: [],
      customers: [],
      orders: [],
      orderItems: [],
      transactions: [],
      movements: [],
    },
    "org-hw",
    nowMs
  );
  assert.equal(empty.completedRevenue, 0);
  assert.equal(empty.avgDealValue, 0);
  assert.equal(empty.closeRatePct, 0);
  assert.equal(empty.products.length, 0);
  assert.equal(empty.monthlyRevenue.length, 0);
});

test("computeCentralDashboardData merges live Toyota + Iron Stock feeds and scopes hardware-services", () => {
  const nowMs = Date.parse("2026-12-12T12:00:00Z");
  const orgs = [
    {
      id: "o2",
      slug: "toyota-dealership",
      name: "Toyota Dealership",
      tagline: "Auto",
      icon_key: "car",
      accent_color: "#f5a524",
      status: "ACTIVE",
      admin_name: "Priya",
      admin_email: "priya@toyotadealer.com",
      revenue_cents: 0,
      customers_count: 0,
      closed_deals_count: 0,
      dashboard_title: "",
      dashboard_subtitle: "",
      table_title: "",
      table_columns: [],
      kpis: [],
      summary_panels: [],
      created_at: "2026-01-01",
    },
    {
      id: "o3",
      slug: "hardware-services",
      name: "Hardware Services",
      tagline: "Iron Stock",
      icon_key: "wrench",
      accent_color: "#32d583",
      status: "ACTIVE",
      admin_name: "Daniel",
      admin_email: "daniel@ironstock.com",
      revenue_cents: 123,
      customers_count: 99,
      closed_deals_count: 99,
      dashboard_title: "",
      dashboard_subtitle: "",
      table_title: "",
      table_columns: [],
      kpis: [],
      summary_panels: [],
      created_at: "2026-01-01",
    },
  ];

  const toyotaSnap = computeToyotaSnapshot(
    {
      vehicles: [
        { id: "v1", model: "Fortuner", year: 2026, stock_no: "S1", category: "SUV", status: "Available", price: 1000000, updated_at: null },
      ],
      units: [],
      customers: [{ id: "tc1", status: "Active" }],
      sales: [
        { id: "ts1", reference: "R1", customer_name: "A", vehicle_name: "Fortuner", sale_date: "2026-12-05", status: "Completed", amount: 1000000 },
      ],
      testDrives: [],
      inquiries: [],
      activityLog: [],
    },
    "o2",
    nowMs
  );

  const hwSnap = computeHardwareSnapshot(
    {
      categories: [{ id: "c1", name: "Tools", slug: "tools", is_active: true }],
      products: [{ id: "p1", category_id: "c1", name: "Grinder", sku: "G1", brand: null, unit: "pc", price: 2500, cost_price: 1500, is_active: true, updated_at: null }],
      inventory: [{ product_id: "p1", quantity_on_hand: 10, reorder_level: 2, updated_at: null }],
      customers: [{ id: "hc1", full_name: "Bob", company_name: null, status: "active" }],
      orders: [{ id: "ho1", order_number: "ORD-1", customer_name: "Bob", company_name: null, fulfillment: "pickup", payment_method: "cash", status: "completed", total: 5000, created_at: "2026-12-06T00:00:00Z" }],
      orderItems: [{ id: "hoi1", order_id: "ho1", product_id: "p1", product_name: "Grinder", unit_price: 2500, quantity: 2, line_total: 5000 }],
      transactions: [],
      movements: [],
    },
    "o3",
    nowMs
  );

  const localProducts = [
    {
      id: "stale-hw",
      organization_id: "o3",
      name: "Stale Seed Wrench",
      category: "Seed",
      unit_price_label: "₱100",
      availability: "In stock",
      updated_label: "Dec 1",
      created_at: "2026-12-01",
    },
  ];

  const all = computeCentralDashboardData({
    organizations: orgs,
    localProducts,
    toyotaLive: { connected: true, fetchedAt: "", adminUrl: "", snapshot: toyotaSnap },
    hardwareLive: { connected: true, fetchedAt: "", adminUrl: "", snapshot: hwSnap },
    selectedOrgSlug: "ALL",
    period: "12m",
  });

  assert.equal(all.groupRevenueCents, 100_500_000);
  assert.equal(all.closedDeals, 2);
  assert.equal(all.monthlySeries.length, 1);
  assert.equal(all.monthlySeries[0].month, "2026-12");
  assert.equal(all.monthlySeries[0].revenue, 1_005_000);
  assert.equal(all.monthlySeries[0].deals, 2);
  assert.equal(all.toyotaCloseRatePct, 100);
  assert.equal(all.hardwareCloseRatePct, 100);
  assert.ok(!all.topItems.some((i) => i.id === "stale-hw"));

  const hwOnly = computeCentralDashboardData({
    organizations: orgs,
    localProducts,
    toyotaLive: { connected: true, fetchedAt: "", adminUrl: "", snapshot: toyotaSnap },
    hardwareLive: { connected: true, fetchedAt: "", adminUrl: "", snapshot: hwSnap },
    selectedOrgSlug: "hardware-services",
    period: "12m",
  });

  assert.equal(hwOnly.groupRevenueCents, 500_000);
  assert.equal(hwOnly.toyotaCloseRatePct, null);
  assert.equal(hwOnly.hardwareCloseRatePct, 100);
  assert.equal(hwOnly.monthlySeries[0].revenue, 5000);
  assert.equal(hwOnly.topItems.length, 1);
  assert.equal(hwOnly.topItems[0].name, "Grinder");
});

test("resolveYearMonth buckets UTC timestamps by Asia/Manila month and keeps bare dates", () => {
  // 2026-11-30T18:00:00Z is 2026-12-01 02:00:00 Asia/Manila -> must land in December
  assert.equal(resolveYearMonth("2026-11-30T18:00:00Z"), "2026-12");
  // 2026-11-30T14:00:00Z is 2026-11-30 22:00:00 Asia/Manila -> stays in November
  assert.equal(resolveYearMonth("2026-11-30T14:00:00Z"), "2026-11");
  // Bare YYYY-MM-DD stays exact
  assert.equal(resolveYearMonth("2026-11-30"), "2026-11");
  assert.equal(resolveYearMonth("bad-date"), null);
});

test("Super Admin role checks and live feed write locks fail closed", () => {
  assert.deepEqual(authorizeSuperAdminCheck(null), { ok: false, status: 401, error: "Unauthorized" });
  assert.deepEqual(authorizeSuperAdminCheck({ app_metadata: { role: "org_admin" } }), {
    ok: false,
    status: 403,
    error: "Forbidden",
  });
  assert.deepEqual(authorizeSuperAdminCheck({ app_metadata: { role: "super_admin" } }), { ok: true });
  assert.equal(isSuperAdminUser({ app_metadata: { role: "org_admin" } }), false);
  assert.equal(isSuperAdminUser({ app_metadata: { role: "super_admin" } }), true);
  assert.match(readOnlyErrorForSlug("toyota-dealership") ?? "", /read-only/i);
  assert.match(readOnlyErrorForSlug("hardware-services") ?? "", /read-only/i);
  assert.match(readOnlyErrorForSlug("the-hungry-moon") ?? "", /read-only/i);
  assert.equal(readOnlyErrorForSlug("food-manufacturing"), null);
});

test("computeFoodSnapshot aggregates hm_daily_stats, unaggregated hm_orders, and handles empty state", () => {
  const nowMs = Date.parse("2026-12-12T12:00:00Z");
  const snap = computeFoodSnapshot(
    {
      dailyStats: [
        {
          id: "2026-12-10",
          data: {
            d: "2026-12-10",
            rev: 100_000,
            orders: 50,
            tips: 2000,
            refunds: 500,
            voids: 1,
            foodCostPct: 32,
            cat: { Filipino: 60_000, Mains: 40_000 },
          },
        },
        {
          id: "2026-12-11",
          data: {
            d: "2026-12-11",
            rev: 150_000,
            orders: 75,
            tips: 3000,
            refunds: 0,
            voids: 0,
            foodCostPct: 34,
            cat: { Filipino: 80_000, Drinks: 70_000 },
          },
        },
      ],
      orders: [
        {
          id: "HM-900",
          data: {
            orderNumber: "HM-900",
            customerName: "Luna",
            status: "completed",
            total: 2500,
            createdAt: "2026-12-12T04:00:00Z",
            items: [{ name: "Adobo sa Gata", category: "Filipino", qty: 5, lineTotal: 2500 }],
          },
        },
        {
          // Open/unpaid order must stay in openPipeline, never inflate completedRevenue or closedDealsCount
          id: "HM-901",
          data: {
            orderNumber: "HM-901",
            customerName: "Marco",
            status: "received",
            total: 7500,
            createdAt: "2026-12-12T05:00:00Z",
          },
        },
        {
          // Refunded order on an existing dailyStats date must still appear in Cancelled/Refunded stage
          id: "HM-898",
          data: {
            orderNumber: "HM-898",
            customerName: "Ana",
            status: "refunded",
            total: 1200,
            createdAt: "2026-12-11T09:00:00Z",
          },
        },
        {
          // Same Manila day as dailyStats -> must not double count revenue
          id: "HM-899",
          data: {
            orderNumber: "HM-899",
            customerName: "Carlo",
            status: "completed",
            total: 9999,
            createdAt: "2026-12-11T10:00:00Z",
          },
        },
      ],
      products: [
        { id: "P01", data: { name: "Adobo sa Gata", category: "Filipino", price: 480, available: true, station: "Grill" } },
      ],
      customers: [{ id: "C1", data: { name: "Luna", segment: "VIP" } }],
      reservations: [{ id: "RSV-1", updated_at: "2026-12-12T02:00:00Z", data: { id: "RSV-1", name: "Carlo", venue: "Celestial Hall", guests: 4, status: "Pending", date: "2026-12-13", time: "7:00 PM" } }],
      purchaseOrders: [{ id: "PO-1", data: { id: "PO-1", supplier: "Kobe", ingredient: "Wagyu", qty: 5, unit: "kg", totalCost: 12000, status: "Received", date: "2026-12-11" } }],
      wastage: [{ id: "W-1", data: { id: "W-1", name: "Basil", qty: 1, unit: "kg", cost: 400, date: "2026-12-11" } }],
      promos: [{ id: "PR1", data: { id: "PR1", code: "NEWMOON20", active: true } }],
      shifts: [{ id: "SH1", data: { id: "SH1", name: "Selene", role: "Administrator" } }],
      settings: [{ id: "main", data: { branch: "BGC Flagship" } }],
    },
    "o1",
    nowMs
  );

  assert.equal(snap.completedRevenue, 252_500);
  assert.equal(snap.revenueCents, 25_250_000);
  assert.equal(snap.closedDealsCount, 126);
  assert.equal(snap.openPipelineCount, 1);
  assert.equal(snap.openPipelineAmount, 7500);
  assert.equal(snap.stages.find((s) => s.id === "food-stage-cancelled")?.count, 1);
  assert.equal(snap.customersCount, 1);
  assert.equal(snap.products.length, 1);
  assert.equal(snap.products[0].isLive, true);
  assert.equal(snap.topProducts[0].name, "Adobo sa Gata");
  assert.equal(snap.categoryMix[0].category, "Filipino");
  assert.equal(snap.categoryMix[0].revenue, 142_500);
  assert.equal(snap.categoryMix[0].units, 5);
  assert.equal(snap.categoryMix.find((c) => c.category === "Drinks")?.units, 0);
  assert.match(snap.activities[0]?.message ?? "", /HM-901/);
  assert.equal(snap.kpis[1].label, "Latest day sales");
  assert.equal(snap.kpis[1].value, "₱150,000");
  assert.equal(snap.kpis[2].label, "Supplier orders");
  assert.equal(getLiveFeedMeta("the-hungry-moon")?.streamUrl, "/api/live/food/stream");
  assert.equal(getLiveFeedMeta("the-hungry-moon")?.pipelineTitle, "Bookings & orders");
  assert.equal(getLiveFeedMeta("hardware-services")?.pipelineTitle, "Order status");

  const empty = computeFoodSnapshot(
    {
      dailyStats: [],
      orders: [],
      products: [],
      customers: [],
      reservations: [],
      purchaseOrders: [],
      wastage: [],
      promos: [],
      shifts: [],
      settings: [],
    },
    "o1",
    nowMs
  );
  assert.equal(empty.completedRevenue, 0);
  assert.equal(empty.avgDealValue, 0);
  assert.equal(empty.closeRatePct, 0);
  assert.equal(empty.products.length, 0);
  assert.equal(empty.monthlyRevenue.length, 0);
});

test("computeCentralDashboardData merges all 3 live feeds and scopes the-hungry-moon", () => {
  const nowMs = Date.parse("2026-12-12T12:00:00Z");
  const orgs = [
    {
      id: "o1",
      slug: "the-hungry-moon",
      name: "The Hungry Moon",
      tagline: "Food",
      icon_key: "factory",
      accent_color: "#f97316",
      status: "ACTIVE",
      admin_name: "Selene",
      admin_email: "selene@hungrymoon.ph",
      revenue_cents: 0,
      customers_count: 0,
      closed_deals_count: 0,
      dashboard_title: "",
      dashboard_subtitle: "",
      table_title: "",
      table_columns: [],
      kpis: [],
      summary_panels: [],
      created_at: "2026-01-01",
    },
  ];
  const foodSnap = computeFoodSnapshot(
    {
      dailyStats: [{ id: "2026-12-11", data: { d: "2026-12-11", rev: 200_000, orders: 100, cat: { Filipino: 200_000 } } }],
      orders: [],
      products: [],
      customers: [{ id: "C1", data: { name: "Luna" } }],
      reservations: [],
      purchaseOrders: [],
      wastage: [],
      promos: [],
      shifts: [],
      settings: [],
    },
    "o1",
    nowMs
  );

  const scoped = computeCentralDashboardData({
    organizations: orgs,
    localProducts: [],
    toyotaLive: null,
    hardwareLive: null,
    foodLive: { connected: true, fetchedAt: "", adminUrl: "", snapshot: foodSnap },
    selectedOrgSlug: "the-hungry-moon",
    period: "all",
  });

  assert.equal(scoped.groupRevenueCents, 20_000_000);
  assert.equal(scoped.closedDeals, 100);
  assert.equal(scoped.foodCloseRatePct, 100);
  assert.equal(scoped.activePipelinePhp, 0);
  assert.equal(scoped.activePipelineCount, 0);
  assert.equal(scoped.categoryMix[0].category, "Filipino");
  assert.equal(scoped.categoryMix[0].unitsCount, 0);
  assert.equal(scoped.categoryMix[0].unitsLabel, "Live revenue");
  assert.equal(scoped.monthlySeries[0].revenue, 200_000);
});

test("resolveFastSnapshot prefers memory -> DB cache -> live fetch, and mergeLiveUpdate preserves snapshot on timeout", async () => {
  const snap = computeFoodSnapshot(
    {
      dailyStats: [{ id: "2026-12-11", data: { d: "2026-12-11", rev: 50_000, orders: 10 } }],
      orders: [],
      products: [],
      customers: [],
      reservations: [],
      purchaseOrders: [],
      wastage: [],
      promos: [],
      shifts: [],
      settings: [],
    },
    "o1"
  );
  const memResult = { connected: true, stale: false, fetchedAt: "2026-12-12T00:00:00Z", adminUrl: "https://a", snapshot: snap };
  const dbResult = { connected: true, stale: true, fetchedAt: "2026-12-11T00:00:00Z", adminUrl: "https://b", snapshot: snap };

  let fetchCalls = 0;
  let persisted = 0;

  // 1. Memory hit skips DB and live fetch
  const r1 = await resolveFastSnapshot({
    slug: "the-hungry-moon",
    dbCache: new Map([["the-hungry-moon", dbResult]]),
    getMemoryCached: () => memResult,
    fetchFresh: async () => {
      fetchCalls += 1;
      return memResult;
    },
  });
  assert.equal(r1.adminUrl, "https://a");
  assert.equal(fetchCalls, 0);

  // 2. DB cache hit skips live fetch when memory is cold
  const r2 = await resolveFastSnapshot({
    slug: "the-hungry-moon",
    dbCache: new Map([["the-hungry-moon", dbResult]]),
    getMemoryCached: () => null,
    fetchFresh: async () => {
      fetchCalls += 1;
      return memResult;
    },
  });
  assert.equal(r2.adminUrl, "https://b");
  assert.equal(r2.stale, true);
  assert.equal(fetchCalls, 0);

  // 3. Empty cache calls live fetch and triggers persistence callback
  const r3 = await resolveFastSnapshot({
    slug: "the-hungry-moon",
    dbCache: new Map(),
    getMemoryCached: () => null,
    fetchFresh: async () => {
      fetchCalls += 1;
      return memResult;
    },
    onFresh: () => {
      persisted += 1;
    },
  });
  assert.equal(r3.connected, true);
  assert.equal(fetchCalls, 1);
  assert.equal(persisted, 1);

  // 4. DB cache beats a cached failure cooldown; cooldown skips live fetch when DB is empty
  const failCooldown = {
    connected: false,
    stale: true,
    fetchedAt: "2026-12-12T00:30:00Z",
    adminUrl: "https://a",
    error: "Upstream request timed out after 5s",
    snapshot: null,
  };
  const r4 = await resolveFastSnapshot({
    slug: "the-hungry-moon",
    dbCache: new Map([["the-hungry-moon", dbResult]]),
    getMemoryCached: () => failCooldown,
    fetchFresh: async () => {
      fetchCalls += 1;
      return memResult;
    },
  });
  assert.equal(r4.connected, true);
  assert.equal(r4.adminUrl, "https://b");
  assert.equal(fetchCalls, 1);

  const r5 = await resolveFastSnapshot({
    slug: "the-hungry-moon",
    dbCache: new Map(),
    getMemoryCached: () => failCooldown,
    fetchFresh: async () => {
      fetchCalls += 1;
      return memResult;
    },
  });
  assert.equal(r5.connected, false);
  assert.equal(fetchCalls, 1);

  // 5. Timeout/error update preserves previous snapshot as stale instead of blanking KPIs
  const preserved = mergeLiveUpdate(memResult, {
    connected: false,
    fetchedAt: "2026-12-12T01:00:00Z",
    adminUrl: "https://a",
    error: "Timeout",
    snapshot: null,
  });
  assert.equal(preserved.connected, true);
  assert.equal(preserved.stale, true);
  assert.equal(preserved.snapshot?.completedRevenue, 50_000);
  assert.equal(preserved.error, "Timeout");
});

test("createFetchWithTimeout aborts with AbortError, connector cools down failures, and saveDbSnapshot dedupes writes", async () => {
  // 1. Timeout must throw AbortError (not TimeoutError) so postgrest-js does not retry 3x
  const timedFetch = createFetchWithTimeout(25, (_url, init) => {
    return new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal.reason), { once: true });
    });
  });
  await assert.rejects(
    () => timedFetch("https://example.invalid/rest/v1/test"),
    (err) => err?.name === "AbortError"
  );

  // 2. Connector records failure cooldown when unconfigured/failing without clearing good cache
  const conn = createExternalSupabaseConnector({
    urlEnvKey: "TEST_MISSING_URL_KEY",
    serviceRoleEnvKey: "TEST_MISSING_SVC_KEY",
    publishableEnvKey: "TEST_MISSING_PUB_KEY",
    emailEnvKey: "TEST_MISSING_EMAIL_KEY",
    passwordEnvKey: "TEST_MISSING_PASS_KEY",
    adminUrlEnvKey: "TEST_MISSING_ADMIN_KEY",
    defaultAdminUrl: "https://example.invalid",
    label: "TestSub",
  });
  const failRes = await conn.runSnapshot(async () => [], () => {
    throw new Error("should not build");
  });
  assert.equal(failRes.connected, false);
  const cooldown = conn.getAnyCachedSnapshot();
  assert.equal(cooldown?.connected, false);
  assert.equal(cooldown?.stale, true);

  // 3. saveDbSnapshot deduplicates identical (slug, fetchedAt) upserts across tabs
  let upsertCount = 0;
  const fakeSupabase = {
    from: () => ({
      upsert: async () => {
        upsertCount += 1;
        return { error: null };
      },
    }),
  };
  const snap = computeFoodSnapshot({
    dailyStats: [],
    orders: [],
    products: [],
    customers: [],
    reservations: [],
    purchaseOrders: [],
    wastage: [],
    promos: [],
    shifts: [],
    settings: [],
  });
  const ok = {
    connected: true,
    stale: false,
    fetchedAt: "2026-12-12T09:00:00Z",
    adminUrl: "https://a",
    snapshot: snap,
  };
  await Promise.all([
    saveDbSnapshot(fakeSupabase, "dedupe-test-org", ok),
    saveDbSnapshot(fakeSupabase, "dedupe-test-org", ok),
  ]);
  assert.equal(upsertCount, 1);
  await saveDbSnapshot(fakeSupabase, "dedupe-test-org", { ...ok, fetchedAt: "2026-12-12T09:01:00Z" });
  assert.equal(upsertCount, 2);
});

test("OLAP ETL normalizers reconcile Toyota, Iron Stock, and Hungry Moon without double-counting", () => {
  const toyotaRows = normalizeToyotaForOlap({
    vehicles: [
      { id: "v1", model: "Fortuner", year: 2026, stock_no: "TY-1", category: "SUV", status: "Available", price: 2100000, updated_at: null },
    ],
    units: [],
    customers: [],
    sales: [
      { id: "s1", reference: "SAL-1", customer_name: "Juan", vehicle_name: "Toyota Fortuner", sale_date: "2026-05-15", status: "Completed", amount: 2100000 },
      { id: "s2", reference: "SAL-2", customer_name: "Maria", vehicle_name: "Toyota Fortuner", sale_date: "2026-05-16", status: "Pending", amount: 2100000 },
    ],
    testDrives: [],
    inquiries: [],
    activityLog: [],
  });
  assert.equal(toyotaRows.length, 2);
  assert.equal(toyotaRows[0].category, "SUV");
  assert.equal(toyotaRows[0].completed_revenue_php, 2100000);
  assert.equal(toyotaRows[0].cost_php, null);
  assert.equal(toyotaRows[1].pipeline_revenue_php, 2100000);

  const hwRows = normalizeHardwareForOlap({
    categories: [{ id: "c1", name: "Power Tools", slug: "power-tools", is_active: true }],
    products: [
      { id: "p1", category_id: "c1", name: "Drill", sku: "DR-1", brand: "Bosch", unit: "pc", price: 5000, cost_price: 3000, is_active: true, updated_at: null },
    ],
    inventory: [],
    customers: [],
    orders: [
      { id: "o1", order_number: "ORD-1", customer_name: "Ana", company_name: "BuildCo", fulfillment: "delivery", payment_method: "gcash", status: "completed", total: 9000, created_at: "2026-05-10T17:30:00Z" },
    ],
    orderItems: [
      { id: "oi1", order_id: "o1", product_id: "p1", product_name: "Drill", unit_price: 5000, quantity: 2, line_total: 10000 },
    ],
    transactions: [],
    movements: [],
  });
  assert.equal(hwRows.length, 1);
  // 2026-05-10T17:30:00Z is 2026-05-11 01:30 in Asia/Manila
  assert.equal(hwRows[0].sale_date, "2026-05-11");
  // Scaled to order.total (9000) when discount existed
  assert.equal(hwRows[0].completed_revenue_php, 9000);
  assert.equal(hwRows[0].cost_php, 6000);
  assert.equal(hwRows[0].customer_segment, "B2B Contractor");

  const foodRows = normalizeFoodForOlap({
    dailyStats: [
      { id: "2026-05-01", data: { d: "2026-05-01", rev: 10000, orders: 20, refunds: 200, foodCostPct: 30, cat: { Mains: 6000, Drinks: 4000 } } },
    ],
    orders: [
      // Same day as hm_daily_stats -> must be skipped to prevent double-counting
      { id: "dup", data: { status: "completed", total: 500, createdAt: "2026-05-01T08:00:00Z", items: [{ name: "Ramen", qty: 1, price: 500 }] } },
      // Unaggregated next day -> included
      { id: "fresh", data: { status: "completed", total: 1200, visitType: "Dine-In", createdAt: "2026-05-02T08:00:00Z", items: [{ name: "Steak", category: "Mains", qty: 2, lineTotal: 1200 }] } },
    ],
    products: [],
    customers: [],
    reservations: [],
    purchaseOrders: [],
    wastage: [],
    promos: [],
    shifts: [],
    settings: [],
  });
  const totalFoodCompleted = foodRows.reduce((s, r) => s + r.completed_revenue_php, 0);
  const totalDailyOrderWeights = foodRows.reduce((s, r) => s + r.order_count_weight, 0);
  const mainsDaily = foodRows.find((r) => r.source_row_key === "food:daily:2026-05-01:Mains");
  const drinksDaily = foodRows.find((r) => r.source_row_key === "food:daily:2026-05-01:Drinks");
  assert.equal(totalFoodCompleted, 11200);
  assert.equal(totalDailyOrderWeights, 20);
  // Proportional allocation: 60% Mains = 12 orders, 40% Drinks = 8 orders (never 0 on secondary categories)
  assert.equal(mainsDaily?.order_count_weight, 12);
  assert.equal(drinksDaily?.order_count_weight, 8);
  assert.equal(foodRows.some((r) => r.source_order_key === "food:ord:dup"), false);
});

test("buildPivotMatrix, pivotMatrixToAoa, aoaToCsv, and aoaToExcelXml merge cross-tabs and neutralize formulas", () => {
  assert.equal(resolveRouteRedirect({ pathname: "/olap", isAuthenticated: false }), "/login");
  assert.equal(resolveRouteRedirect({ pathname: "/olap", isAuthenticated: true, role: "super_admin" }), null);

  const matrix = buildPivotMatrix({
    rows: [
      { org_name: "=Toyota, Inc.", year: "2026", completed_revenue_php: 2100000, _gmask: 0, is_grand_total: false, is_subtotal: false, pct_of_total: 70 },
      { org_name: "=Toyota, Inc.", year: null, completed_revenue_php: 2100000, _gmask: 1, is_grand_total: false, is_subtotal: true, pct_of_total: 70 },
      { org_name: null, year: "2026", completed_revenue_php: 3000000, _gmask: 2, is_grand_total: false, is_subtotal: true, pct_of_total: 100 },
      { org_name: null, year: null, completed_revenue_php: 3000000, _gmask: 3, is_grand_total: true, is_subtotal: false, pct_of_total: 100 },
    ],
    totals: { completed_revenue_php: 3000000, _gmask: 3, is_grand_total: true, is_subtotal: false },
    facets: null,
    meta: { row_dims: ["org_name"], col_dims: ["year"], measures: ["completed_revenue_php"], compare: null, mode: "rollup", top_n: null },
  });

  // Cross-tab detail cell + row total must merge into ONE row (never duplicate!)
  assert.equal(matrix.rows.length, 1);
  assert.equal(matrix.rows[0].cells["2026"], 2100000);
  assert.equal(matrix.rows[0].metrics.completed_revenue_php, 2100000);
  assert.deepEqual(matrix.colKeys, ["2026"]);
  assert.equal(matrix.colTotals["2026"], 3000000);
  assert.equal(matrix.grandTotalRow?.metrics.completed_revenue_php, 3000000);

  const aoa = pivotMatrixToAoa(matrix);
  const csv = aoaToCsv(aoa);
  assert.ok(csv.includes(`"'=Toyota, Inc."`));
  assert.ok(csv.includes("Grand Total"));

  const xml = aoaToExcelXml(aoa);
  assert.ok(xml.includes(`'=${"Toyota, Inc."}`));
  assert.ok(xml.includes(`<Data ss:Type="Number">2100000</Data>`));
});

test("normalizeSnapshotFallbackForOlap, CUBE subtotals, and peso-to-centavo compact formatting", () => {
  const fallback = normalizeSnapshotFallbackForOlap(
    "toyota-dealership",
    "Toyota Dealership",
    "Automotive",
    "#f5a524",
    {
      kpis: [],
      pipeline: [],
      records: [],
      products: [],
      activities: [],
      summaryPanels: [],
      monthlyRevenue: [
        { month: "2026-04", label: "Apr '26", revenue: 4500000, deals: 3 },
        { month: "2026-05", label: "May '26", revenue: 6200000, deals: 4 },
      ],
      categoryRevenue: [],
      itemRevenue: [],
      revenueCents: 1070000000,
      customersCount: 7,
      closedDealsCount: 7,
      activePipelinePhp: 0,
      activePipelineCount: 0,
      avgOrderValuePhp: 1528571,
      recentOrdersCount: 4,
    }
  );
  assert.equal(fallback.length, 2);
  assert.equal(fallback[0].sale_date, "2026-04-01");
  assert.equal(fallback[0].source_grain, "daily_rollup");
  assert.equal(fallback[1].completed_revenue_php, 6200000);
  assert.equal(fallback[1].order_count_weight, 4);

  // CUBE mode with 2 row dims keeps detail rows, subtotals, and grand total distinct
  const cube = buildPivotMatrix({
    rows: [
      { org_name: "Toyota Dealership", category: "SUV", completed_revenue_php: 5000, _gmask: 0, is_grand_total: false, is_subtotal: false, pct_of_total: 100 },
      { org_name: "Toyota Dealership", category: null, completed_revenue_php: 5000, _gmask: 1, is_grand_total: false, is_subtotal: true, pct_of_total: 100 },
      { org_name: null, category: "SUV", completed_revenue_php: 5000, _gmask: 2, is_grand_total: false, is_subtotal: true, pct_of_total: 100 },
      { org_name: null, category: null, completed_revenue_php: 5000, _gmask: 3, is_grand_total: true, is_subtotal: false, pct_of_total: 100 },
    ],
    totals: { completed_revenue_php: 5000, _gmask: 3, is_grand_total: true, is_subtotal: false },
    facets: null,
    meta: { row_dims: ["org_name", "category"], col_dims: [], measures: ["completed_revenue_php"], compare: null, mode: "cube", top_n: null },
  });
  assert.equal(cube.rows.length, 3);
  assert.equal(cube.rows.filter((r) => r.isSubtotal).length, 2);
  assert.equal(cube.grandTotalRow?.metrics.completed_revenue_php, 5000);

  // Guard peso-to-centavo conversion used by OLAP headline KPI
  assert.equal(formatRevenueCompact(Math.round(268128528.17 * 100)), "₱268.13M");
});

test("Regression guards: zero-rev food refunds, discounted hardware totals, inactive org scoping, and hub catch", async () => {
  const nowMs = Date.parse("2026-12-12T12:00:00Z");

  // 1. Finding 9: rev=0 with positive cat breakdown and refunds must not fabricate revenue or explode refunds
  const zeroRevFood = normalizeFoodForOlap({
    dailyStats: [
      {
        id: "2026-05-03",
        data: { d: "2026-05-03", rev: 0, orders: 0, refunds: 500, cat: { Mains: 300, Drinks: 200 } },
      },
    ],
    orders: [],
    products: [],
    customers: [],
    reservations: [],
    purchaseOrders: [],
    wastage: [],
    promos: [],
    shifts: [],
    settings: [],
  });
  const mainsZero = zeroRevFood.find((r) => r.category === "Mains");
  const drinksZero = zeroRevFood.find((r) => r.category === "Drinks");
  assert.equal(mainsZero?.completed_revenue_php, 0);
  assert.equal(drinksZero?.completed_revenue_php, 0);
  assert.equal(mainsZero?.refund_or_void_php, 300);
  assert.equal(drinksZero?.refund_or_void_php, 200);

  // 2. Finding 12: computeHardwareSnapshot reconciles discounted order_items and itemless completed orders to order.total
  const hwSnap = computeHardwareSnapshot(
    {
      categories: [
        { id: "c1", name: "Power Tools", slug: "power-tools", is_active: true },
        { id: "c2", name: "Plumbing", slug: "plumbing", is_active: true },
      ],
      products: [
        { id: "p1", category_id: "c1", name: "Drill", sku: "D1", brand: null, unit: "pc", price: 6000, cost_price: 4000, is_active: true, updated_at: null },
        { id: "p2", category_id: "c2", name: "Pipe", sku: "P1", brand: null, unit: "pc", price: 4000, cost_price: 2000, is_active: true, updated_at: null },
      ],
      inventory: [],
      customers: [],
      orders: [
        { id: "o1", order_number: "ORD-1", customer_name: "Ana", company_name: null, fulfillment: "pickup", payment_method: "cash", status: "completed", total: 9000, created_at: "2026-12-10T09:00:00Z" },
        { id: "o2", order_number: "ORD-2", customer_name: "Ben", company_name: null, fulfillment: "pickup", payment_method: "cash", status: "completed", total: 1500, created_at: "2026-12-11T09:00:00Z" },
      ],
      orderItems: [
        { id: "oi1", order_id: "o1", product_id: "p1", product_name: "Drill", unit_price: 6000, quantity: 1, line_total: 6000 },
        { id: "oi2", order_id: "o1", product_id: "p2", product_name: "Pipe", unit_price: 4000, quantity: 1, line_total: 4000 },
      ],
      transactions: [],
      movements: [],
    },
    "org-hw",
    nowMs
  );
  assert.equal(hwSnap.completedRevenue, 10500);
  const catTotal = hwSnap.categoryMix.reduce((sum, c) => sum + c.revenue, 0);
  assert.equal(catTotal, 10500);
  assert.equal(hwSnap.categoryMix.find((c) => c.category === "Power Tools")?.revenue, 5400);
  assert.equal(hwSnap.categoryMix.find((c) => c.category === "Plumbing")?.revenue, 3600);
  assert.equal(hwSnap.categoryMix.find((c) => c.category === "Hardware")?.revenue, 1500);
  assert.equal(hwSnap.topProducts.find((p) => p.name === "Drill")?.revenue, 5400);

  // 3. Finding 11: INACTIVE organizations are excluded from "ALL" totals & donut, but remain inspectable when selected directly
  const toyotaSnap = computeToyotaSnapshot(
    {
      vehicles: [{ id: "v1", model: "Vios", year: 2026, stock_no: "S1", category: "Sedan", status: "Available", price: 1000000, updated_at: null }],
      units: [],
      customers: [{ id: "c1", status: "Active" }],
      sales: [{ id: "s1", reference: "R1", customer_name: "A", vehicle_name: "Vios", sale_date: "2026-12-01", status: "Completed", amount: 1000000 }],
      testDrives: [],
      inquiries: [],
      activityLog: [],
    },
    "o2",
    nowMs
  );
  const orgs = [
    {
      id: "o1",
      slug: "active-biz",
      name: "Active Biz",
      tagline: "Active",
      icon_key: "building",
      accent_color: "#32d583",
      status: "ACTIVE",
      admin_name: "Alex",
      admin_email: "alex@biz.io",
      revenue_cents: 100_000_000,
      customers_count: 10,
      closed_deals_count: 5,
      dashboard_title: "",
      dashboard_subtitle: "",
      table_title: "",
      table_columns: [],
      kpis: [],
      summary_panels: [],
      created_at: "2026-01-01",
    },
    {
      id: "o2",
      slug: "toyota-dealership",
      name: "Toyota Dealership",
      tagline: "Auto",
      icon_key: "car",
      accent_color: "#f5a524",
      status: "INACTIVE",
      admin_name: "Priya",
      admin_email: "priya@toyota.io",
      revenue_cents: 50_000_000,
      customers_count: 5,
      closed_deals_count: 2,
      dashboard_title: "",
      dashboard_subtitle: "",
      table_title: "",
      table_columns: [],
      kpis: [],
      summary_panels: [],
      created_at: "2026-01-01",
    },
  ];

  const allView = computeCentralDashboardData({
    organizations: orgs,
    localProducts: [],
    toyotaLive: { connected: true, fetchedAt: "", adminUrl: "", snapshot: toyotaSnap },
    selectedOrgSlug: "ALL",
    period: "all",
  });
  assert.equal(allView.groupRevenueCents, 100_000_000);
  assert.equal(allView.orgContribution.length, 1);
  assert.equal(allView.orgContribution[0].slug, "active-biz");
  assert.equal(allView.toyotaCloseRatePct, null);
  assert.equal(allView.monthlySeries.length, 0);

  const directInactive = computeCentralDashboardData({
    organizations: orgs,
    localProducts: [],
    toyotaLive: { connected: true, fetchedAt: "", adminUrl: "", snapshot: toyotaSnap },
    selectedOrgSlug: "toyota-dealership",
    period: "all",
  });
  assert.equal(directInactive.selectedOrg?.slug, "toyota-dealership");
  assert.equal(directInactive.groupRevenueCents, 100_000_000);
  assert.equal(directInactive.toyotaCloseRatePct, 100);
  assert.equal(directInactive.monthlySeries.length, 1);

  // 4. Finding 5: createToyotaBroadcastHub catches fetchSnapshot rejections without crashing
  let emitErrChange = () => {};
  const errHub = createToyotaBroadcastHub({
    debounceMs: 10,
    startUpstream: (onChange) => {
      emitErrChange = onChange;
      return () => {};
    },
    fetchSnapshot: async () => {
      throw new Error("Simulated upstream outage");
    },
  });
  const errEvents = [];
  const unsub = errHub.subscribe((ev) => errEvents.push(ev));
  emitErrChange();
  await new Promise((r) => setTimeout(r, 40));
  unsub();
  assert.ok(
    errEvents.some(
      (e) => e.type === "snapshot" && e.payload.connected === false && /outage/i.test(e.payload.error ?? "")
    )
  );

  // 5. Comped (total=0) Hardware & live Food orders must never fabricate OLAP revenue
  const compedHw = normalizeHardwareForOlap({
    categories: [{ id: "c1", name: "Tools", slug: "tools", is_active: true }],
    products: [{ id: "p1", category_id: "c1", name: "Hammer", sku: "H1", brand: null, unit: "pc", price: 500, cost_price: 200, is_active: true, updated_at: null }],
    inventory: [],
    customers: [],
    orders: [{ id: "o0", order_number: "ORD-0", customer_name: "Ana", company_name: null, fulfillment: "pickup", payment_method: "cash", status: "completed", total: 0, created_at: "2026-12-10T09:00:00Z" }],
    orderItems: [{ id: "oi0", order_id: "o0", product_id: "p1", product_name: "Hammer", unit_price: 500, quantity: 2, line_total: 1000 }],
    transactions: [],
    movements: [],
  });
  assert.equal(compedHw.length, 1);
  assert.equal(compedHw[0].completed_revenue_php, 0);
  assert.equal(compedHw[0].revenue_php, 0);

  const compedFood = normalizeFoodForOlap({
    dailyStats: [],
    orders: [
      {
        id: "hm-comp",
        data: {
          status: "completed",
          total: 0,
          createdAt: "2026-12-10T09:00:00Z",
          items: [{ name: "Adobo", category: "Filipino", qty: 2, lineTotal: 960 }],
        },
      },
    ],
    products: [],
    customers: [],
    reservations: [],
    purchaseOrders: [],
    wastage: [],
    promos: [],
    shifts: [],
    settings: [],
  });
  assert.equal(compedFood.length, 1);
  assert.equal(compedFood[0].completed_revenue_php, 0);
  assert.equal(compedFood[0].revenue_php, 0);

  // 6. Broadcast hub idleGraceMs keeps upstream warm across fast 50s SSE rotation, then cleans up after grace
  let graceStarts = 0;
  let graceStops = 0;
  const graceHub = createToyotaBroadcastHub({
    idleGraceMs: 40,
    startUpstream: (_onChange, onStatus) => {
      graceStarts += 1;
      onStatus("live");
      return () => {
        graceStops += 1;
      };
    },
    fetchSnapshot: async () => ({
      connected: true,
      fetchedAt: "2026-12-12T00:00:00Z",
      adminUrl: "",
      snapshot: null,
    }),
  });
  const firstEvents = [];
  const u1 = graceHub.subscribe((ev) => firstEvents.push(ev));
  u1();
  assert.equal(graceStarts, 1);
  assert.equal(graceStops, 0);
  // Fast reconnect within grace window reuses upstream and immediately receives "live"
  const secondEvents = [];
  const u2 = graceHub.subscribe((ev) => secondEvents.push(ev));
  assert.equal(graceStarts, 1);
  assert.equal(graceStops, 0);
  assert.ok(secondEvents.some((e) => e.type === "status" && e.status === "live"));
  u2();
  await new Promise((r) => setTimeout(r, 70));
  assert.equal(graceStops, 1);

  // 7. buildPivotMatrix skips partial-column CUBE subtotals, sorts cross-tab rows by primary measure, and preserves 0% on empty results
  const multiColCube = buildPivotMatrix({
    rows: [
      { org_name: "Hardware Services", year: "2024", quarter: "2024-Q1", completed_revenue_php: 500, _gmask: 0, is_grand_total: false, is_subtotal: false, pct_of_total: 10 },
      { org_name: "Hardware Services", year: null, quarter: "2024-Q1", completed_revenue_php: 500, _gmask: 2, is_grand_total: false, is_subtotal: true, pct_of_total: 10 },
      { org_name: "Hardware Services", year: null, quarter: null, completed_revenue_php: 500, _gmask: 3, is_grand_total: false, is_subtotal: true, pct_of_total: 10 },
      { org_name: "Toyota Dealership", year: "2024", quarter: "2024-Q1", completed_revenue_php: 4500, _gmask: 0, is_grand_total: false, is_subtotal: false, pct_of_total: 90 },
      { org_name: "Toyota Dealership", year: null, quarter: null, completed_revenue_php: 4500, _gmask: 3, is_grand_total: false, is_subtotal: true, pct_of_total: 90 },
      { org_name: null, year: "2024", quarter: "2024-Q1", completed_revenue_php: 5000, _gmask: 4, is_grand_total: false, is_subtotal: true, pct_of_total: 100 },
      { org_name: null, year: null, quarter: null, completed_revenue_php: 5000, _gmask: 7, is_grand_total: true, is_subtotal: false, pct_of_total: 100 },
    ],
    totals: { completed_revenue_php: 5000, _gmask: 7, is_grand_total: true, is_subtotal: false, pct_of_total: 100 },
    facets: null,
    meta: { row_dims: ["org_name"], col_dims: ["year", "quarter"], measures: ["completed_revenue_php"], compare: null, mode: "cube", top_n: null },
  });
  assert.deepEqual(multiColCube.colKeys, ["2024 · 2024-Q1"]);
  assert.equal(multiColCube.rows[0].labels[0], "Toyota Dealership");
  assert.equal(multiColCube.rows[1].labels[0], "Hardware Services");

  const emptyRollup = buildPivotMatrix({
    rows: [
      { org_name: null, completed_revenue_php: 0, _gmask: 1, is_grand_total: true, is_subtotal: false, pct_of_total: 0 },
    ],
    totals: { completed_revenue_php: 0, _gmask: 1, is_grand_total: true, is_subtotal: false, pct_of_total: 0 },
    facets: null,
    meta: { row_dims: ["org_name"], col_dims: [], measures: ["completed_revenue_php"], compare: null, mode: "rollup", top_n: null },
  });
  assert.equal(emptyRollup.rows.length, 0);
  assert.equal(emptyRollup.grandTotalRow?.pctOfTotal, 0);

  // 8. All-module audit regressions: status-measure reconciliation, valid compare modes, null colTotals/exports, Price TBD, Hungry Moon stages & offline seed isolation
  assert.equal(
    reconcileStatusMeasures(["completed_revenue_php", "order_count"], ["Active Pipeline"])[0],
    "pipeline_revenue_php"
  );
  assert.equal(
    reconcileStatusMeasures(["completed_revenue_php", "order_count"], ["Cancelled / Voided"])[0],
    "refund_or_void_php"
  );
  assert.equal(
    reconcileStatusMeasures(
      ["pipeline_revenue_php", "completed_revenue_php"],
      ["Active Pipeline", "Cancelled / Voided"]
    )[0],
    "revenue_php"
  );
  assert.equal(
    reconcileStatusMeasures(["pipeline_revenue_php", "completed_revenue_php"], undefined)[0],
    "completed_revenue_php"
  );
  assert.equal(
    reconcileStatusMeasures(["order_count", "completed_revenue_php"], ["Active Pipeline"])[0],
    "order_count"
  );

  assert.deepEqual(getValidCompareModes(["month"], []), ["MoM", "YoY"]);
  assert.deepEqual(getValidCompareModes(["quarter"], []), ["QoQ", "YoY"]);
  assert.deepEqual(getValidCompareModes(["week"], []), ["YoY"]);
  assert.deepEqual(getValidCompareModes(["org_name"], []), []);
  assert.deepEqual(getValidCompareModes(["month"], ["org_name"]), []);

  const nullMarginCrossTab = buildPivotMatrix({
    rows: [
      { org_name: "Toyota Dealership", category: "SUV", year: "2026", gross_margin_php: null, _gmask: 0, is_grand_total: false, is_subtotal: false, pct_of_total: null },
      { org_name: "Toyota Dealership", category: "SUV", year: null, gross_margin_php: null, _gmask: 1, is_grand_total: false, is_subtotal: true, pct_of_total: null },
      { org_name: null, category: "SUV", year: "2026", gross_margin_php: null, _gmask: 4, is_grand_total: false, is_subtotal: true, pct_of_total: null },
      { org_name: null, category: null, year: "2026", gross_margin_php: null, _gmask: 6, is_grand_total: false, is_subtotal: true, pct_of_total: null },
      { org_name: null, category: null, year: null, gross_margin_php: null, _gmask: 7, is_grand_total: true, is_subtotal: false, pct_of_total: 0 },
    ],
    totals: { gross_margin_php: null, _gmask: 7, is_grand_total: true, is_subtotal: false, pct_of_total: 0 },
    facets: null,
    meta: { row_dims: ["org_name", "category"], col_dims: ["year"], measures: ["gross_margin_php"], compare: null, mode: "cube", top_n: null },
  });
  // Skips redundant cross-org "Subtotal | SUV" row and preserves null colTotal instead of coercing to 0
  assert.equal(nullMarginCrossTab.rows.length, 1);
  assert.equal(nullMarginCrossTab.colTotals["2026"], null);
  const nullAoa = pivotMatrixToAoa(nullMarginCrossTab);
  assert.equal(nullAoa[1][2], "");
  assert.equal(nullAoa[2][2], "");

  // Unpriced vehicles render "Price TBD" and Vehicle stock headlines total vehicles (not "0% reserved")
  const tbdToyota = computeToyotaSnapshot(
    {
      vehicles: [{ id: "v0", model: "Land Cruiser FJ", year: 2027, stock_no: "FJ1", category: "SUV", status: "Available", price: 0, updated_at: null }],
      units: [{ id: "u0", model: "Land Cruiser FJ", year: 2027, available: 10, reserved: 0, status: "Available", updated_at: null }],
      customers: [],
      sales: [],
      testDrives: [],
      inquiries: [],
      activityLog: [],
    },
    "o2",
    nowMs
  );
  assert.equal(tbdToyota.products[0].unit_price_label, "Price TBD");
  assert.equal(tbdToyota.kpis[2].value, "10 vehicles");

  // Hungry Moon uses consolidated daily stats in stages (not 1/0 from hm_orders), looks up menu category, and supplements catalog items on dashboard
  const foodStageSnap = computeFoodSnapshot(
    {
      dailyStats: [{ id: "2026-12-11", data: { d: "2026-12-11", rev: 500_000, orders: 400, voids: 12, refunds: 8_500, cat: { Starters: 500_000 } } }],
      orders: [{ id: "HM-1", data: { orderNumber: "HM-1", status: "completed", total: 460, createdAt: "2024-01-26T11:00:00Z", items: [{ name: "Kinilaw na Tanigue", qty: 1, lineTotal: 460 }] } }],
      products: [
        { id: "P1", data: { name: "Kinilaw na Tanigue", category: "Starters", price: 460, available: true } },
        { id: "P2", data: { name: "Lunar Wagyu", category: "Mains", price: 2450, available: true } },
        { id: "P3", data: { name: "Unpriced Dish", category: "Desserts", price: 0, available: true } },
      ],
      customers: [],
      reservations: [{ id: "RSV-1", updated_at: "2026-12-12T08:00:00Z", data: { id: "RSV-1", name: "Paolo", status: "Pending", date: "2026-12-20", guests: 4 } }],
      purchaseOrders: [],
      wastage: [],
      promos: [],
      shifts: [],
      settings: [],
    },
    "o1",
    nowMs
  );
  assert.equal(foodStageSnap.stages.find((s) => s.id === "food-stage-completed")?.count, 401);
  assert.equal(foodStageSnap.stages.find((s) => s.id === "food-stage-cancelled")?.count, 12);
  assert.equal(foodStageSnap.topProducts[0].category, "Starters");
  assert.equal(foodStageSnap.records[0].reference_code, "RSV-1");
  assert.equal(foodStageSnap.products.find((p) => p.name === "Unpriced Dish")?.unit_price_label, "Price TBD");

  // Offline live org never falls back to fake seed revenue or stale local seed products
  const offlineDash = computeCentralDashboardData({
    organizations: [
      {
        id: "o2",
        slug: "toyota-dealership",
        name: "Toyota Dealership",
        tagline: "Auto",
        icon_key: "car",
        accent_color: "#f5a524",
        status: "ACTIVE",
        admin_name: "Priya",
        admin_email: "priya@toyota.io",
        revenue_cents: 172_000_000,
        customers_count: 214,
        closed_deals_count: 67,
        dashboard_title: "",
        dashboard_subtitle: "",
        table_title: "",
        table_columns: [],
        kpis: [],
        summary_panels: [],
        created_at: "2026-01-01",
      },
    ],
    localProducts: [
      { id: "seed-1", organization_id: "o2", name: "Fake Camry", category: "Vehicle", unit_price_label: "₱32,400", availability: "12 units", updated_label: "Dec 1", created_at: "2026-01-01" },
    ],
    toyotaLive: { connected: false, fetchedAt: "", adminUrl: "", snapshot: null },
    selectedOrgSlug: "ALL",
    period: "all",
  });
  assert.equal(offlineDash.groupRevenueCents, 0);
  assert.equal(offlineDash.topItems.length, 0);

  // 9. Ratio primary measure preserves null Grand Total pctOfTotal (renders "—", not "0%")
  const ratioMatrix = buildPivotMatrix({
    rows: [
      { org_name: "Toyota Dealership", avg_order_value_php: 1792744.19, _gmask: 0, is_grand_total: false, is_subtotal: false, pct_of_total: null, running_total: null },
      { org_name: null, avg_order_value_php: 3413.78, _gmask: 1, is_grand_total: true, is_subtotal: false, pct_of_total: null, running_total: null },
    ],
    totals: { avg_order_value_php: 3413.78, _gmask: 1, is_grand_total: true, is_subtotal: false, pct_of_total: null },
    facets: null,
    meta: { row_dims: ["org_name"], col_dims: [], measures: ["avg_order_value_php"], compare: null, mode: "rollup", top_n: null },
  });
  assert.equal(ratioMatrix.rows[0].pctOfTotal, null);
  assert.equal(ratioMatrix.rows[0].runningTotal, null);
  assert.equal(ratioMatrix.grandTotalRow?.pctOfTotal, null);
});

test("pingTable retries expired JWTs via runTables, caches results, and reuses snapshot sync", async () => {
  const origFetch = globalThis.fetch;
  const envKeys = [
    "TEST_PING_URL",
    "TEST_PING_SVC",
    "TEST_PING_PUB",
    "TEST_PING_EMAIL",
    "TEST_PING_PASS",
    "TEST_PING_ADMIN",
  ];
  const savedEnv = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]));
  let authCalls = 0;
  let restCalls = 0;

  try {
    process.env.TEST_PING_URL = "https://ping-test.supabase.co";
    delete process.env.TEST_PING_SVC;
    process.env.TEST_PING_PUB = "test-anon-key";
    process.env.TEST_PING_EMAIL = "admin@example.com";
    process.env.TEST_PING_PASS = "secret";
    process.env.TEST_PING_ADMIN = "https://admin.example.com";

    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.includes("/auth/v1/token")) {
        authCalls += 1;
        return new Response(
          JSON.stringify({
            access_token: `jwt-${authCalls}`,
            token_type: "bearer",
            expires_in: 3600,
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            refresh_token: "rt",
            user: { id: "u1" },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      restCalls += 1;
      if (restCalls === 1) {
        return new Response(JSON.stringify({ code: "PGRST301", message: "JWT expired" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify([{ id: "row-1" }]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    const cfg = {
      urlEnvKey: "TEST_PING_URL",
      serviceRoleEnvKey: "TEST_PING_SVC",
      publishableEnvKey: "TEST_PING_PUB",
      emailEnvKey: "TEST_PING_EMAIL",
      passwordEnvKey: "TEST_PING_PASS",
      adminUrlEnvKey: "TEST_PING_ADMIN",
      defaultAdminUrl: "https://fallback.example.com",
      label: "PingTest",
    };

    // 1. First ping gets PGRST301 -> clears token, re-authenticates, retries, and succeeds
    const conn1 = createExternalSupabaseConnector(cfg);
    const firstPing = await conn1.pingTable("orders");
    assert.equal(firstPing.connected, true);
    assert.equal(authCalls, 2);
    assert.equal(restCalls, 2);

    // 2. Second ping within 30s returns cached result without any extra network calls
    const cachedPing = await conn1.pingTable("orders");
    assert.equal(cachedPing.connected, true);
    assert.equal(cachedPing.fetchedAt, firstPing.fetchedAt);
    assert.equal(authCalls, 2);
    assert.equal(restCalls, 2);

    // 3. Successful runSnapshot primes latestPingCache so pingTable skips network completely
    const conn2 = createExternalSupabaseConnector(cfg);
    const snap = computeFoodSnapshot({
      dailyStats: [],
      orders: [],
      products: [],
      customers: [],
      reservations: [],
      purchaseOrders: [],
      wastage: [],
      promos: [],
      shifts: [],
      settings: [],
    });
    const snapRes = await conn2.runSnapshot(
      (client) => Promise.all([client.from("orders").select("id").limit(1)]),
      () => snap
    );
    assert.equal(snapRes.connected, true);
    const restCallsAfterSnap = restCalls;
    const syncedPing = await conn2.pingTable("orders");
    assert.equal(syncedPing.connected, true);
    assert.equal(syncedPing.snapshot, null);
    assert.equal(syncedPing.fetchedAt, snapRes.fetchedAt);
    assert.equal(restCalls, restCallsAfterSnap);
  } finally {
    globalThis.fetch = origFetch;
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
  }
});

test("structured live product fields, syncOrgProducts RPC, and stable OLAP sku_or_ref", async () => {
  // 1. Live snapshot builders emit structured source_key, sku_or_ref, unit_price_php, and stock_quantity
  const toyotaSnap = computeToyotaSnapshot(
    {
      vehicles: [
        { id: "v1", model: "Zenix", year: 2026, stock_no: "STK-99", category: "MPV", status: "Available", price: 1676000, updated_at: "2026-12-22T00:00:00Z" },
        { id: "v2", model: "FJ", year: 2027, stock_no: null, category: "SUV", status: "Available", price: 0, updated_at: "2026-12-22T00:00:00Z" },
      ],
      units: [{ id: "u1", model: "Zenix", year: 2026, available: 4, reserved: 1, status: "Available", updated_at: "2026-12-22T00:00:00Z" }],
      customers: [],
      sales: [],
      testDrives: [],
      inquiries: [],
      activityLog: [],
    },
    "org-toyota"
  );
  assert.equal(toyotaSnap.products[0].source_key, "toyota-veh-v1");
  assert.equal(toyotaSnap.products[0].sku_or_ref, "STK-99");
  assert.equal(toyotaSnap.products[0].unit_price_php, 1676000);
  assert.equal(toyotaSnap.products[0].stock_quantity, 4);
  assert.equal(toyotaSnap.products[1].unit_price_php, null);
  assert.equal(toyotaSnap.products[1].stock_quantity, null);

  const hwSnap = computeHardwareSnapshot(
    {
      categories: [{ id: "c1", name: "Electrical", slug: "elec", is_active: true }],
      products: [{ id: "p1", category_id: "c1", name: "Wire", sku: "IS-EL-01", brand: "VoltEdge", unit: "roll", price: 1890, cost_price: 1200, is_active: true, updated_at: "2026-12-22T00:00:00Z" }],
      inventory: [{ product_id: "p1", quantity_on_hand: 0, reorder_level: 5, updated_at: "2026-12-22T00:00:00Z" }],
      customers: [],
      orders: [],
      orderItems: [],
      transactions: [],
      movements: [],
    },
    "org-hw"
  );
  assert.equal(hwSnap.products[0].source_key, "hw-prod-p1");
  assert.equal(hwSnap.products[0].sku_or_ref, "IS-EL-01");
  assert.equal(hwSnap.products[0].unit_price_php, 1890);
  assert.equal(hwSnap.products[0].stock_quantity, 0);

  const foodSnap = computeFoodSnapshot(
    {
      dailyStats: [],
      orders: [],
      products: [{ id: "P009", data: { name: "Seafood Kare-Kare", category: "Mains", price: 820, available: false }, updated_at: "2026-12-22T00:00:00Z" }],
      customers: [],
      reservations: [],
      purchaseOrders: [],
      wastage: [],
      promos: [],
      shifts: [],
      settings: [],
    },
    "org-food"
  );
  assert.equal(foodSnap.products[0].source_key, "food-prod-P009");
  assert.equal(foodSnap.products[0].sku_or_ref, "P009");
  assert.equal(foodSnap.products[0].unit_price_php, 820);
  assert.equal(foodSnap.products[0].stock_quantity, null);

  // 2. saveDbSnapshot calls sync_org_products when products are non-empty, and skips RPC when empty
  const rpcCalls = [];
  let failRpc = false;
  const fakeSb = {
    from: () => ({ upsert: async () => ({ error: null }) }),
    rpc: async (name, args) => {
      rpcCalls.push({ name, args });
      return { error: failRpc ? { message: "rpc boom" } : null };
    },
  };
  assert.equal(await syncOrgProducts(fakeSb, "toyota-dealership", []), true);
  assert.equal(rpcCalls.length, 0);

  failRpc = true;
  await saveDbSnapshot(fakeSb, "toyota-sync-test", {
    connected: true,
    fetchedAt: "2026-12-23T01:00:00Z",
    adminUrl: "https://toyota.example",
    snapshot: toyotaSnap,
  });
  assert.equal(rpcCalls.length, 1);
  // Failed RPC rolled back dedupe key so same fetchedAt retries cleanly
  failRpc = false;
  await saveDbSnapshot(fakeSb, "toyota-sync-test", {
    connected: true,
    fetchedAt: "2026-12-23T01:00:00Z",
    adminUrl: "https://toyota.example",
    snapshot: toyotaSnap,
  });
  assert.equal(rpcCalls.length, 2);
  assert.equal(rpcCalls[1].name, "sync_org_products");
  assert.equal(rpcCalls[1].args.p_org_slug, "toyota-sync-test");
  assert.equal(rpcCalls[1].args.p_products.length, 2);
  assert.equal(rpcCalls[1].args.p_products[0].unit_price_php, 1676000);

  // Malformed created_at strings are normalized to valid ISO timestamps instead of throwing in Postgres
  await syncOrgProducts(fakeSb, "the-hungry-moon", [
    { ...foodSnap.products[0], created_at: "not-a-timestamp" },
  ]);
  assert.equal(rpcCalls.length, 3);
  assert.match(rpcCalls[2].args.p_products[0].created_at, /^\d{4}-\d{2}-\d{2}T/);

  // 3. OLAP normalizers emit stable product-level sku_or_ref (no SO-* order numbers or YYYY-MM-DD prefixes)
  const toyotaOlap = normalizeToyotaForOlap({
    vehicles: [{ id: "v1", model: "Vios", year: 2026, stock_no: "VIOS-26", category: "Sedan", status: "Available", price: 900000, updated_at: null }],
    sales: [
      { id: "s1", reference: "SO-20010", customer_name: "Ana", vehicle_name: "Vios", sale_date: "2026-12-10", status: "Completed", amount: 900000 },
      { id: "s2", reference: "SO-99999", customer_name: "Ben", vehicle_name: "Discontinued Model", sale_date: "2026-12-11", status: "Completed", amount: 850000 },
    ],
  });
  assert.equal(toyotaOlap[0].sku_or_ref, "VIOS-26");
  assert.equal(toyotaOlap[1].sku_or_ref, "—");

  // 4. Multi-row cross-tab keeps each business grouped directly above its own Subtotal row
  const groupedCrossTab = buildPivotMatrix({
    rows: [
      { org_name: "Toyota Dealership", category: "SUV", year: "2026", completed_revenue_php: 500, _gmask: 0, is_grand_total: false, is_subtotal: false },
      { org_name: "Toyota Dealership", category: "SUV", year: null, completed_revenue_php: 500, _gmask: 1, is_grand_total: false, is_subtotal: true },
      { org_name: "Toyota Dealership", category: "Sedan", year: "2026", completed_revenue_php: 200, _gmask: 0, is_grand_total: false, is_subtotal: false },
      { org_name: "Toyota Dealership", category: "Sedan", year: null, completed_revenue_php: 200, _gmask: 1, is_grand_total: false, is_subtotal: true },
      { org_name: "Toyota Dealership", category: null, year: "2026", completed_revenue_php: 700, _gmask: 2, is_grand_total: false, is_subtotal: true },
      { org_name: "Toyota Dealership", category: null, year: null, completed_revenue_php: 700, _gmask: 3, is_grand_total: false, is_subtotal: true },
      { org_name: "The Hungry Moon", category: "Mains", year: "2026", completed_revenue_php: 400, _gmask: 0, is_grand_total: false, is_subtotal: false },
      { org_name: "The Hungry Moon", category: "Mains", year: null, completed_revenue_php: 400, _gmask: 1, is_grand_total: false, is_subtotal: true },
      { org_name: "The Hungry Moon", category: null, year: "2026", completed_revenue_php: 400, _gmask: 2, is_grand_total: false, is_subtotal: true },
      { org_name: "The Hungry Moon", category: null, year: null, completed_revenue_php: 400, _gmask: 3, is_grand_total: false, is_subtotal: true },
      { org_name: null, category: null, year: "2026", completed_revenue_php: 1100, _gmask: 6, is_grand_total: false, is_subtotal: true },
      { org_name: null, category: null, year: null, completed_revenue_php: 1100, _gmask: 7, is_grand_total: true, is_subtotal: false },
    ],
    totals: { completed_revenue_php: 1100, _gmask: 7, is_grand_total: true, is_subtotal: false },
    facets: null,
    meta: { row_dims: ["org_name", "category"], col_dims: ["year"], measures: ["completed_revenue_php"], compare: null, mode: "rollup", top_n: null },
  });
  assert.deepEqual(
    groupedCrossTab.rows.map((r) => `${r.labels.join("|")}:${r.isSubtotal ? "sub" : "row"}`),
    [
      "Toyota Dealership|SUV:row",
      "Toyota Dealership|Sedan:row",
      "Toyota Dealership|Subtotal:sub",
      "The Hungry Moon|Mains:row",
      "The Hungry Moon|Subtotal:sub",
    ]
  );

  // 5. Regular multi-row rollup groups each business above its Subtotal and recomputes additive Running Total
  const groupedRollup = buildPivotMatrix({
    rows: [
      { org_name: "Toyota Dealership", category: "SUV", completed_revenue_php: 500, _gmask: 0, is_grand_total: false, is_subtotal: false, running_total: 500 },
      { org_name: "The Hungry Moon", category: "Mains", completed_revenue_php: 400, _gmask: 0, is_grand_total: false, is_subtotal: false, running_total: 900 },
      { org_name: "Toyota Dealership", category: "Sedan", completed_revenue_php: 200, _gmask: 0, is_grand_total: false, is_subtotal: false, running_total: 1100 },
      { org_name: "Toyota Dealership", category: null, completed_revenue_php: 700, _gmask: 1, is_grand_total: false, is_subtotal: true, running_total: null },
      { org_name: "The Hungry Moon", category: null, completed_revenue_php: 400, _gmask: 1, is_grand_total: false, is_subtotal: true, running_total: null },
      { org_name: null, category: null, completed_revenue_php: 1100, _gmask: 3, is_grand_total: true, is_subtotal: false, running_total: null },
    ],
    totals: { completed_revenue_php: 1100, _gmask: 3, is_grand_total: true, is_subtotal: false },
    facets: null,
    meta: { row_dims: ["org_name", "category"], col_dims: [], measures: ["completed_revenue_php"], compare: null, mode: "rollup", top_n: null },
  });
  assert.deepEqual(
    groupedRollup.rows.map((r) => `${r.labels.join("|")}:${r.runningTotal ?? "sub"}`),
    [
      "Toyota Dealership|SUV:500",
      "Toyota Dealership|Sedan:700",
      "Toyota Dealership|Subtotal:sub",
      "The Hungry Moon|Mains:1100",
      "The Hungry Moon|Subtotal:sub",
    ]
  );

  // 6. Top N cross-tab omits ghost empty columns (like 2022) that have no kept rows
  const topNCrossTab = buildPivotMatrix({
    rows: [
      { org_name: "Toyota Dealership", year: "2026", completed_revenue_php: 500, _gmask: 0, is_grand_total: false, is_subtotal: false },
      { org_name: "Toyota Dealership", year: null, completed_revenue_php: 500, _gmask: 1, is_grand_total: false, is_subtotal: true },
      { org_name: null, year: "2022", completed_revenue_php: 90, _gmask: 2, is_grand_total: false, is_subtotal: true },
      { org_name: null, year: "2026", completed_revenue_php: 500, _gmask: 2, is_grand_total: false, is_subtotal: true },
      { org_name: null, year: null, completed_revenue_php: 590, _gmask: 3, is_grand_total: true, is_subtotal: false },
    ],
    totals: { completed_revenue_php: 590, _gmask: 3, is_grand_total: true, is_subtotal: false },
    facets: null,
    meta: { row_dims: ["org_name"], col_dims: ["year"], measures: ["completed_revenue_php"], compare: null, mode: "rollup", top_n: 1 },
  });
  assert.deepEqual(topNCrossTab.colKeys, ["2026"]);

  const foodOlap = normalizeFoodForOlap({
    dailyStats: [{ id: "2026-12-10", data: { d: "2026-12-10", rev: 10000, orders: 10, cat: { Mains: 10000 } } }],
    orders: [{ id: "o1", data: { orderNumber: "HM-99", status: "preparing", total: 820, items: [{ name: "Seafood Kare-Kare", qty: 1, price: 820 }] }, updated_at: "2026-12-11T00:00:00Z" }],
    products: [{ id: "P009", data: { name: "Seafood Kare-Kare", category: "Mains", station: "Grill" }, updated_at: null }],
  });
  assert.equal(foodOlap.find((r) => r.source_grain === "daily_rollup")?.sku_or_ref, "Mains");
  assert.equal(foodOlap.find((r) => r.source_grain === "line_item")?.sku_or_ref, "P009");
});

test("createExternalRealtimeSubscriber cancels retry on SUBSCRIBED and ignores CLOSED during teardown", async () => {
  const attempts = [];
  const statuses = [];
  const subscribe = createExternalRealtimeSubscriber({
    channelName: "test-ch",
    tables: ["orders"],
    retryDelayMs: 30,
    idleGraceMs: 0,
    getRealtimeConfig: async () => ({ url: "https://rt.invalid", apiKey: "k", accessToken: "tok" }),
    fetchSnapshot: async () => ({ connected: true, fetchedAt: "", adminUrl: "", snapshot: null }),
    createRealtimeClient: () => {
      let cb = null;
      const attempt = {
        emit: (s) => cb?.(s),
        removed: 0,
        disconnected: 0,
      };
      attempts.push(attempt);
      const fakeChannel = {
        on() {
          return fakeChannel;
        },
        subscribe(fn) {
          cb = fn;
          return fakeChannel;
        },
      };
      return {
        channel: () => fakeChannel,
        removeChannel: async () => {
          attempt.removed += 1;
          // Mirror real @supabase/realtime-js firing CLOSED synchronously/asynchronously on teardown.
          cb?.("CLOSED");
          return "ok";
        },
        realtime: {
          setAuth: async () => {},
          disconnect: async () => {
            attempt.disconnected += 1;
          },
        },
      };
    },
  });

  const unsub = subscribe("org-1", (ev) => {
    if (ev.type === "status") statuses.push(ev.status);
  });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(attempts.length, 1);

  // Brief hiccup arms retryTimer, then auto-recovery emits SUBSCRIBED -> must cancel retryTimer!
  attempts[0].emit("CHANNEL_ERROR");
  attempts[0].emit("SUBSCRIBED");
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(attempts.length, 1, "SUBSCRIBED must cancel pending retry timer");
  assert.equal(statuses.at(-1), "live");

  // Unrecovered error triggers retry #2; teardown of attempt #1 emits CLOSED which must NOT arm retry #3.
  attempts[0].emit("CHANNEL_ERROR");
  await new Promise((r) => setTimeout(r, 55));
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].removed, 1);
  attempts[1].emit("SUBSCRIBED");
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(attempts.length, 2, "CLOSED from removed attempt #1 must not schedule attempt #3");

  unsub();
});
