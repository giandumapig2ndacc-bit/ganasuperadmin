import type { SupabaseClient } from "@supabase/supabase-js";
import { createExternalSupabaseConnector } from "@/lib/external-supabase";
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

// shortcut: full-table fetch on burst changes capped at 10,000 rows per table; move rollups to an external SQL RPC if Toyota exceeds 2,000 sales
const MAX_PAGES = 10;
const PAGE_SIZE = 1000;

export const getToyotaRealtimeConfig = connector.getRealtimeConfig;

export function pingToyotaConnection(): Promise<ToyotaLiveResult> {
  return connector.pingTable("vehicles");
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

export const getAnyCachedToyotaSnapshot = connector.getAnyCachedSnapshot;

export async function getRecentOrFreshToyotaSnapshot(
  toyotaOrgId?: string,
  maxAgeMs = 15_000
): Promise<ToyotaLiveResult> {
  return connector.getCachedSnapshot(maxAgeMs) ?? fetchToyotaSnapshot(toyotaOrgId);
}

function mapToyotaRaw(results: Awaited<ReturnType<typeof queryToyotaTables>>) {
  const [vehiclesRes, unitsRes, customersRes, salesRes, drivesRes, inquiriesRes, actRes] = results;
  return {
    vehicles: (vehiclesRes.data ?? []) as ToyotaVehicleRow[],
    units: (unitsRes.data ?? []) as ToyotaUnitRow[],
    customers: (customersRes.data ?? []) as ToyotaCustomerRow[],
    sales: (salesRes.data ?? []) as ToyotaSaleRow[],
    testDrives: (drivesRes.data ?? []) as ToyotaTestDriveRow[],
    inquiries: (inquiriesRes.data ?? []) as ToyotaInquiryRow[],
    activityLog: (actRes.data ?? []) as ToyotaActivityRow[],
  };
}

export async function fetchToyotaRawData() {
  const res = await connector.runTables(queryToyotaTables);
  if (!res.ok) return res;
  return { ok: true as const, data: mapToyotaRaw(res.results) };
}

export function fetchToyotaSnapshot(toyotaOrgId?: string): Promise<ToyotaLiveResult> {
  return connector.runSnapshot(queryToyotaTables, (results) =>
    computeToyotaSnapshot(mapToyotaRaw(results), toyotaOrgId ?? "toyota-live")
  );
}
