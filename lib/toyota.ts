import type { SupabaseClient } from "@supabase/supabase-js";
import {
  authorizeSuperAdminLiveAccess,
  createExternalSupabaseConnector,
} from "@/lib/external-supabase";
import {
  computeToyotaSnapshot,
  fetchPagedRows,
  type ToyotaActivityRow,
  type ToyotaCustomerRow,
  type ToyotaInquiryRow,
  type ToyotaLiveResult,
  type ToyotaSaleRow,
  type ToyotaTestDriveRow,
  type ToyotaUnitRow,
  type ToyotaVehicleRow,
} from "@/lib/toyota-metrics";

const connector = createExternalSupabaseConnector({
  urlEnvKey: "TOYOTA_SUPABASE_URL",
  serviceRoleEnvKey: "TOYOTA_SUPABASE_SERVICE_ROLE_KEY",
  publishableEnvKey: "TOYOTA_SUPABASE_PUBLISHABLE_KEY",
  emailEnvKey: "TOYOTA_ADMIN_EMAIL",
  passwordEnvKey: "TOYOTA_ADMIN_PASSWORD",
  adminUrlEnvKey: "TOYOTA_ADMIN_URL",
  defaultAdminUrl: "https://toyotaadealershipadmin.vercel.app",
  label: "Toyota",
});

// shortcut: capped at 10,000 rows per table; move rollups to a SQL RPC if Toyota exceeds 10k sales
const MAX_PAGES = 10;
const PAGE_SIZE = 1000;

export const getToyotaRealtimeConfig = connector.getRealtimeConfig;

export function pingToyotaConnection(): Promise<ToyotaLiveResult> {
  return connector.pingTable("vehicles");
}

export function authorizeToyotaAccess(supabase: SupabaseClient) {
  return authorizeSuperAdminLiveAccess(supabase, "toyota-dealership");
}

async function queryToyotaTables(client: SupabaseClient) {
  return Promise.all([
    client
      .from("vehicles")
      .select("id, model, year, stock_no, category, status, price, updated_at")
      .order("updated_at", { ascending: false })
      .limit(200),
    client
      .from("units")
      .select("id, model, year, available, reserved, status, updated_at")
      .order("updated_at", { ascending: false })
      .limit(200),
    fetchPagedRows<ToyotaCustomerRow>(
      (from, to) =>
        client.from("customers").select("id, status").order("id", { ascending: true }).range(from, to),
      PAGE_SIZE,
      MAX_PAGES
    ),
    fetchPagedRows<ToyotaSaleRow>(
      (from, to) =>
        client
          .from("sales")
          .select("id, reference, customer_name, vehicle_name, sale_date, status, amount")
          .order("created_at", { ascending: false })
          .range(from, to),
      PAGE_SIZE,
      MAX_PAGES
    ),
    fetchPagedRows<ToyotaTestDriveRow>(
      (from, to) =>
        client
          .from("test_drives")
          .select("id, customer_name, vehicle_name, preferred_date, advisor_name, status")
          .order("created_at", { ascending: false })
          .range(from, to),
      PAGE_SIZE,
      MAX_PAGES
    ),
    client.from("inquiries_services").select("id, category, status").limit(200),
    client
      .from("activity_log")
      .select("id, action, actor_name, area, created_at, status")
      .order("created_at", { ascending: false })
      .limit(10),
  ]);
}

export async function getRecentOrFreshToyotaSnapshot(
  toyotaOrgId?: string,
  maxAgeMs = 3_000
): Promise<ToyotaLiveResult> {
  return connector.getCachedSnapshot(maxAgeMs) ?? fetchToyotaSnapshot(toyotaOrgId);
}

export async function fetchToyotaSnapshot(toyotaOrgId?: string): Promise<ToyotaLiveResult> {
  const adminUrl = connector.getAdminUrl();
  const fetchedAt = new Date().toISOString();

  const { client, error } = await connector.getClient();
  if (!client) {
    return { connected: false, fetchedAt, adminUrl, error, snapshot: null };
  }

  try {
    let results = await queryToyotaTables(client);

    const firstErr = results.find((r) => r.error)?.error;
    const isAuthErr =
      firstErr &&
      (firstErr.code === "PGRST301" || /jwt|expired|unauthorized/i.test(firstErr.message));
    if (isAuthErr && connector.hasCachedToken()) {
      connector.clearToken();
      const retry = await connector.getClient();
      if (retry.client) {
        results = await queryToyotaTables(retry.client);
      }
    }

    const queryErr = results.find((r) => r.error)?.error;
    if (queryErr) {
      return {
        connected: false,
        fetchedAt,
        adminUrl,
        error: queryErr.message,
        snapshot: null,
      };
    }

    const [vehiclesRes, unitsRes, customersRes, salesRes, drivesRes, inquiriesRes, actRes] = results;

    const snapshot = computeToyotaSnapshot(
      {
        vehicles: (vehiclesRes.data ?? []) as ToyotaVehicleRow[],
        units: (unitsRes.data ?? []) as ToyotaUnitRow[],
        customers: (customersRes.data ?? []) as ToyotaCustomerRow[],
        sales: (salesRes.data ?? []) as ToyotaSaleRow[],
        testDrives: (drivesRes.data ?? []) as ToyotaTestDriveRow[],
        inquiries: (inquiriesRes.data ?? []) as ToyotaInquiryRow[],
        activityLog: (actRes.data ?? []) as ToyotaActivityRow[],
      },
      toyotaOrgId ?? "toyota-live"
    );

    const okResult: ToyotaLiveResult = {
      connected: true,
      fetchedAt,
      adminUrl,
      snapshot,
    };
    connector.setCachedSnapshot(okResult);
    return okResult;
  } catch (err) {
    return {
      connected: false,
      fetchedAt,
      adminUrl,
      error: err instanceof Error ? err.message : "Failed to connect to Toyota Supabase.",
      snapshot: null,
    };
  }
}
