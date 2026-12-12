import type { IconKey } from "@/lib/types";

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}

export const SUPER_ADMIN_ROUTES = ["/dashboard", "/organizations", "/products", "/olap"];

export function isSuperAdminRoute(pathname: string): boolean {
  return SUPER_ADMIN_ROUTES.some((route) => pathname.startsWith(route));
}

export function isProtectedRoute(pathname: string): boolean {
  return isSuperAdminRoute(pathname) || pathname.startsWith("/orgs");
}

export function isSuperAdminUser(
  user: { app_metadata?: Record<string, unknown> } | null | undefined
): boolean {
  return user?.app_metadata?.role === "super_admin";
}

export function authorizeSuperAdminCheck(
  user: { app_metadata?: Record<string, unknown> } | null | undefined
): { ok: true } | { ok: false; status: 401 | 403; error: string } {
  if (!user) return { ok: false, status: 401, error: "Unauthorized" };
  if (!isSuperAdminUser(user)) return { ok: false, status: 403, error: "Forbidden" };
  return { ok: true };
}

export interface LiveFeedMeta {
  feedName: string;
  adminLabel: string;
  shortAdminLabel: string;
  eyebrow: string;
  pipelineTitle: string;
  streamUrl: string;
  refreshUrl: string;
  defaultTableTitle: string;
  readOnlyError: string;
}

export const LIVE_FEEDS: Record<string, LiveFeedMeta> = {
  "the-hungry-moon": {
    feedName: "Hungry Moon",
    adminLabel: "Open Hungry Moon Admin",
    shortAdminLabel: "Hungry Moon Admin",
    eyebrow: "Live culinary store feed",
    pipelineTitle: "Bookings & order flow",
    streamUrl: "/api/live/food/stream",
    refreshUrl: "/api/live/food",
    defaultTableTitle: "Live orders, bookings & POs",
    readOnlyError: "The Hungry Moon is a live read-only feed. Make changes inside Hungry Moon Admin.",
  },
  "hardware-services": {
    feedName: "Iron Stock",
    adminLabel: "Open Iron Stock Admin",
    shortAdminLabel: "Iron Stock Admin",
    eyebrow: "Live hardware store feed",
    pipelineTitle: "Order pipeline",
    streamUrl: "/api/live/hardware/stream",
    refreshUrl: "/api/live/hardware",
    defaultTableTitle: "Recent orders & stock movements",
    readOnlyError:
      "Hardware Services (Iron Stock) is a live read-only feed. Make changes inside Iron Stock Admin.",
  },
  "toyota-dealership": {
    feedName: "Toyota Dealership",
    adminLabel: "Open Toyota Admin",
    shortAdminLabel: "Toyota Admin",
    eyebrow: "Live dealership feed",
    pipelineTitle: "Sales pipeline",
    streamUrl: "/api/live/toyota/stream",
    refreshUrl: "/api/live/toyota",
    defaultTableTitle: "Recent sales & test drives",
    readOnlyError:
      "Toyota Dealership is a live read-only feed. Make changes inside Toyota Admin.",
  },
};

export function getLiveFeedMeta(slug?: string | null): LiveFeedMeta | null {
  return slug ? LIVE_FEEDS[slug] ?? null : null;
}

export function readOnlyErrorForSlug(slug?: string | null): string | null {
  return getLiveFeedMeta(slug)?.readOnlyError ?? null;
}

export function resolveRouteRedirect(input: {
  pathname: string;
  isAuthenticated: boolean;
  role?: string;
}): string | null {
  const { pathname, isAuthenticated, role } = input;
  const isSuperAdmin = isAuthenticated && role === "super_admin";

  if (!isSuperAdmin) {
    return pathname === "/" || isProtectedRoute(pathname) ? "/login" : null;
  }

  if (pathname === "/login" || pathname === "/") {
    return "/dashboard";
  }

  return null;
}

const VALID_ICON_KEYS: IconKey[] = ["factory", "wrench", "car", "building"];

const ACCENT_MAP: Record<IconKey, string> = {
  factory: "#f97316",
  wrench: "#60a5fa",
  car: "#f5a524",
  building: "#32d583",
};

export type ParsedCreateOrg =
  | {
      ok: true;
      data: {
        slug: string;
        name: string;
        tagline: string;
        iconKey: IconKey;
        accentColor: string;
        adminName: string;
        adminEmail: string;
        revenueCents: number;
        customersCount: number;
        closedDealsCount: number;
      };
    }
  | { ok: false; error: string };

export function parseCreateOrgInput(formData: FormData): ParsedCreateOrg {
  const name = String(formData.get("name") ?? "").trim();
  const tagline = String(formData.get("tagline") ?? "").trim();
  const rawIcon = String(formData.get("icon_key") ?? "building");
  const adminName = String(formData.get("admin_name") ?? "").trim();
  const adminEmail = String(formData.get("admin_email") ?? "").trim();
  const revenueDollars = Number(formData.get("revenue_dollars") ?? 0);
  const customersCount = Number(formData.get("customers_count") ?? 0);
  const closedDealsCount = Number(formData.get("closed_deals_count") ?? 0);

  if (!name || !tagline || !adminName || !adminEmail) {
    return { ok: false, error: "Please fill in all required organization fields." };
  }

  const slug = slugify(name);
  if (!slug) {
    return { ok: false, error: "Organization name must contain valid characters." };
  }

  const iconKey: IconKey = VALID_ICON_KEYS.includes(rawIcon as IconKey)
    ? (rawIcon as IconKey)
    : "building";

  return {
    ok: true,
    data: {
      slug,
      name,
      tagline,
      iconKey,
      accentColor: ACCENT_MAP[iconKey],
      adminName,
      adminEmail,
      revenueCents: Math.max(
        0,
        Math.round((Number.isFinite(revenueDollars) ? revenueDollars : 0) * 100)
      ),
      customersCount: Math.max(0, Math.round(Number.isFinite(customersCount) ? customersCount : 0)),
      closedDealsCount: Math.max(
        0,
        Math.round(Number.isFinite(closedDealsCount) ? closedDealsCount : 0)
      ),
    },
  };
}
