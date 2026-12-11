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

export const SUPER_ADMIN_ROUTES = ["/dashboard", "/organizations", "/products"];

export function isSuperAdminRoute(pathname: string): boolean {
  return SUPER_ADMIN_ROUTES.some((route) => pathname.startsWith(route));
}

export function isProtectedRoute(pathname: string): boolean {
  return isSuperAdminRoute(pathname) || pathname.startsWith("/orgs");
}

export function resolveRouteRedirect(input: {
  pathname: string;
  isAuthenticated: boolean;
  role?: string;
  orgSlug?: string | null;
}): string | null {
  const { pathname, isAuthenticated, role, orgSlug } = input;

  if (!isAuthenticated) {
    return pathname === "/" || isProtectedRoute(pathname) ? "/login" : null;
  }

  const isSuperAdmin = role === "super_admin";
  const orgTarget = orgSlug ? `/orgs/${orgSlug}` : null;

  if (pathname === "/login") {
    return isSuperAdmin ? "/dashboard" : orgTarget;
  }

  if (pathname === "/") {
    return isSuperAdmin ? "/dashboard" : orgTarget ?? "/login";
  }

  if (!isSuperAdmin && isSuperAdminRoute(pathname)) {
    return orgTarget ?? "/login";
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
