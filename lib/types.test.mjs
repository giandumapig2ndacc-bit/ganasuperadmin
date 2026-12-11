import assert from "node:assert/strict";
import test from "node:test";
import { isValidSlug, parseCreateOrgInput, resolveRouteRedirect, slugify } from "./routing.ts";
import { formatRevenueCompact } from "./types.ts";

test("formatRevenueCompact matches currency formatting", () => {
  assert.equal(formatRevenueCompact(382400000), "$3.82M");
  assert.equal(formatRevenueCompact(172000000), "$1.72M");
  assert.equal(formatRevenueCompact(124000000), "$1.24M");
  assert.equal(formatRevenueCompact(86400000), "$864K");
  assert.equal(formatRevenueCompact(50000), "$500");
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
