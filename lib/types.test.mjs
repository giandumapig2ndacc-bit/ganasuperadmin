import assert from "node:assert/strict";
import test from "node:test";
import { isValidSlug, parseCreateOrgInput, resolveRouteRedirect, slugify } from "./routing.ts";
import { computeToyotaSnapshot } from "./toyota-metrics.ts";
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
});
