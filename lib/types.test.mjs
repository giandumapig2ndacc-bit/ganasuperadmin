import assert from "node:assert/strict";
import test from "node:test";
import { computeCentralDashboardData, parsePricePhp } from "./dashboard-analytics.ts";
import { isValidSlug, parseCreateOrgInput, resolveRouteRedirect, slugify } from "./routing.ts";
import { computeToyotaSnapshot, createToyotaBroadcastHub, fetchPagedRows } from "./toyota-metrics.ts";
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

test("resolveRouteRedirect enforces role boundaries without redirect loops", () => {
  assert.equal(resolveRouteRedirect({ pathname: "/", isAuthenticated: false }), "/login");
  assert.equal(resolveRouteRedirect({ pathname: "/dashboard", isAuthenticated: false }), "/login");
  assert.equal(resolveRouteRedirect({ pathname: "/login", isAuthenticated: false }), null);
  assert.equal(
    resolveRouteRedirect({ pathname: "/login", isAuthenticated: true, role: "super_admin" }),
    "/dashboard"
  );
  assert.equal(
    resolveRouteRedirect({
      pathname: "/dashboard",
      isAuthenticated: true,
      role: "org_admin",
      orgSlug: "food-manufacturing",
    }),
    "/orgs/food-manufacturing"
  );
  assert.equal(
    resolveRouteRedirect({
      pathname: "/orgs/food-manufacturing",
      isAuthenticated: true,
      role: "org_admin",
      orgSlug: "food-manufacturing",
    }),
    null
  );
  // Regression test: unassigned org_admin on /login must not loop /login -> /login
  assert.equal(
    resolveRouteRedirect({
      pathname: "/login",
      isAuthenticated: true,
      role: "org_admin",
      orgSlug: null,
    }),
    null
  );
  assert.equal(
    resolveRouteRedirect({
      pathname: "/dashboard",
      isAuthenticated: true,
      role: "org_admin",
      orgSlug: null,
    }),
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
