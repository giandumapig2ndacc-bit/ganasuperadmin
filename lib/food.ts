import type { SupabaseClient } from "@supabase/supabase-js";
import { createExternalSupabaseConnector } from "@/lib/external-supabase";
import {
  computeFoodSnapshot,
  type HmCustomerData,
  type HmDailyStatData,
  type HmJsonRow,
  type HmOrderData,
  type HmProductData,
  type HmPromoData,
  type HmPurchaseOrderData,
  type HmReservationData,
  type HmSettingsData,
  type HmShiftData,
  type HmWastageData,
} from "@/lib/food-metrics";
import { fetchPagedRows, type ToyotaLiveResult } from "@/lib/toyota-metrics";

const connector = createExternalSupabaseConnector({
  urlEnvKey: "FOOD_SUPABASE_URL",
  serviceRoleEnvKey: "FOOD_SUPABASE_SERVICE_ROLE_KEY",
  publishableEnvKey: "FOOD_SUPABASE_PUBLISHABLE_KEY",
  emailEnvKey: "FOOD_ADMIN_EMAIL",
  passwordEnvKey: "FOOD_ADMIN_PASSWORD",
  adminUrlEnvKey: "FOOD_ADMIN_URL",
  defaultAdminUrl: "https://hungry-moon.vercel.app/#/ops/admin",
  label: "The Hungry Moon",
});

// shortcut: capped at 10,000 rows per table; move daily_stats rollup to an external SQL RPC if exceeding 10k days
const MAX_PAGES = 10;
const PAGE_SIZE = 1000;

export const getFoodRealtimeConfig = connector.getRealtimeConfig;

export function pingFoodConnection() {
  return connector.pingTable("hm_daily_stats");
}

export const getAnyCachedFoodSnapshot = connector.getAnyCachedSnapshot;

async function fetchDailyStatsParallel(
  client: SupabaseClient
): Promise<{ data: HmJsonRow<HmDailyStatData>[] | null; error: { message: string; code?: string } | null }> {
  // Fetch the first two 1,000-row pages in parallel (1,096 days span 2 pages) to halve roundtrips.
  const [p0, p1] = await Promise.all([
    client.from("hm_daily_stats").select("id, data").order("id", { ascending: true }).range(0, PAGE_SIZE - 1),
    client
      .from("hm_daily_stats")
      .select("id, data")
      .order("id", { ascending: true })
      .range(PAGE_SIZE, PAGE_SIZE * 2 - 1),
  ]);
  if (p0.error) return { data: null, error: p0.error };
  if (p1.error) return { data: null, error: p1.error };

  const rows = [
    ...((p0.data ?? []) as HmJsonRow<HmDailyStatData>[]),
    ...((p1.data ?? []) as HmJsonRow<HmDailyStatData>[]),
  ];
  if ((p1.data?.length ?? 0) === PAGE_SIZE) {
    const rest = await fetchPagedRows<HmJsonRow<HmDailyStatData>>(
      (from, to) =>
        client
          .from("hm_daily_stats")
          .select("id, data")
          .order("id", { ascending: true })
          .range(PAGE_SIZE * 2 + from, PAGE_SIZE * 2 + to),
      PAGE_SIZE,
      MAX_PAGES - 2
    );
    if (rest.error) return { data: null, error: rest.error };
    rows.push(...(rest.data ?? []));
  }
  return { data: rows, error: null };
}

async function queryFoodTables(client: SupabaseClient) {
  return Promise.all([
    fetchDailyStatsParallel(client),
    fetchPagedRows<HmJsonRow<HmOrderData>>(
      (from, to) =>
        client
          .from("hm_orders")
          .select("id, data, updated_at")
          .order("updated_at", { ascending: false })
          .range(from, to),
      PAGE_SIZE,
      MAX_PAGES
    ),
    fetchPagedRows<HmJsonRow<HmProductData>>(
      (from, to) =>
        client
          .from("hm_products")
          .select("id, data, updated_at")
          .order("id", { ascending: true })
          .range(from, to),
      PAGE_SIZE,
      MAX_PAGES
    ),
    client.from("hm_customers").select("id, data").limit(500),
    client
      .from("hm_reservations")
      .select("id, data, updated_at")
      .order("updated_at", { ascending: false })
      .limit(200),
    client
      .from("hm_purchase_orders")
      .select("id, data, updated_at")
      .order("updated_at", { ascending: false })
      .limit(500),
    client
      .from("hm_wastage")
      .select("id, data, updated_at")
      .order("updated_at", { ascending: false })
      .limit(200),
    client.from("hm_promos").select("id, data").limit(100),
    client.from("hm_shifts").select("id, data, updated_at").limit(100),
    client.from("hm_settings").select("id, data").limit(10),
  ]);
}

export async function getRecentOrFreshFoodSnapshot(
  foodOrgId?: string,
  maxAgeMs = 15_000
): Promise<ToyotaLiveResult> {
  return connector.getCachedSnapshot(maxAgeMs) ?? fetchFoodSnapshot(foodOrgId);
}

function mapFoodRaw(results: Awaited<ReturnType<typeof queryFoodTables>>) {
  const [
    dailyRes,
    ordersRes,
    productsRes,
    customersRes,
    reservationsRes,
    poRes,
    wastageRes,
    promosRes,
    shiftsRes,
    settingsRes,
  ] = results;
  return {
    dailyStats: (dailyRes.data ?? []) as HmJsonRow<HmDailyStatData>[],
    orders: (ordersRes.data ?? []) as HmJsonRow<HmOrderData>[],
    products: (productsRes.data ?? []) as HmJsonRow<HmProductData>[],
    customers: (customersRes.data ?? []) as HmJsonRow<HmCustomerData>[],
    reservations: (reservationsRes.data ?? []) as HmJsonRow<HmReservationData>[],
    purchaseOrders: (poRes.data ?? []) as HmJsonRow<HmPurchaseOrderData>[],
    wastage: (wastageRes.data ?? []) as HmJsonRow<HmWastageData>[],
    promos: (promosRes.data ?? []) as HmJsonRow<HmPromoData>[],
    shifts: (shiftsRes.data ?? []) as HmJsonRow<HmShiftData>[],
    settings: (settingsRes.data ?? []) as HmJsonRow<HmSettingsData>[],
  };
}

export async function fetchFoodRawData() {
  const res = await connector.runTables(queryFoodTables);
  if (!res.ok) return res;
  return { ok: true as const, data: mapFoodRaw(res.results) };
}

export function fetchFoodSnapshot(foodOrgId?: string): Promise<ToyotaLiveResult> {
  return connector.runSnapshot(queryFoodTables, (results) =>
    computeFoodSnapshot(mapFoodRaw(results), foodOrgId ?? "food-live")
  );
}
