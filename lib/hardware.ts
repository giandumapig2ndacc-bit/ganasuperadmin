import type { SupabaseClient } from "@supabase/supabase-js";
import { createExternalSupabaseConnector } from "@/lib/external-supabase";
import {
  computeHardwareSnapshot,
  type HardwareCategoryRow,
  type HardwareCustomerRow,
  type HardwareInventoryRow,
  type HardwareMovementRow,
  type HardwareOrderItemRow,
  type HardwareOrderRow,
  type HardwareProductRow,
  type HardwareTransactionRow,
} from "@/lib/hardware-metrics";
import { fetchPagedRows, type ToyotaLiveResult } from "@/lib/toyota-metrics";

const connector = createExternalSupabaseConnector({
  urlEnvKey: "HARDWARE_SUPABASE_URL",
  serviceRoleEnvKey: "HARDWARE_SUPABASE_SERVICE_ROLE_KEY",
  publishableEnvKey: "HARDWARE_SUPABASE_PUBLISHABLE_KEY",
  emailEnvKey: "HARDWARE_ADMIN_EMAIL",
  passwordEnvKey: "HARDWARE_ADMIN_PASSWORD",
  adminUrlEnvKey: "HARDWARE_ADMIN_URL",
  defaultAdminUrl: "https://aclint-hardware-system.vercel.app",
  label: "Iron Stock",
});

// shortcut: full-table fetch on burst changes capped at 10,000 rows per table; move rollups to an external SQL RPC if Hardware exceeds 2,000 orders
const MAX_PAGES = 10;
const PAGE_SIZE = 1000;

export const getHardwareRealtimeConfig = connector.getRealtimeConfig;

export function pingHardwareConnection() {
  return connector.pingTable("products");
}

async function queryHardwareTables(client: SupabaseClient) {
  return Promise.all([
    client.from("categories").select("id, name, slug, is_active").limit(200),
    fetchPagedRows<HardwareProductRow>(
      (from, to) =>
        client
          .from("products")
          .select("id, category_id, name, sku, brand, unit, price, cost_price, is_active, updated_at")
          .order("updated_at", { ascending: false })
          .range(from, to),
      PAGE_SIZE,
      MAX_PAGES
    ),
    fetchPagedRows<HardwareInventoryRow>(
      (from, to) =>
        client
          .from("inventory")
          .select("product_id, quantity_on_hand, reorder_level, updated_at")
          .order("product_id", { ascending: true })
          .range(from, to),
      PAGE_SIZE,
      MAX_PAGES
    ),
    fetchPagedRows<HardwareCustomerRow>(
      (from, to) =>
        client
          .from("customers")
          .select("id, full_name, company_name, status")
          .order("id", { ascending: true })
          .range(from, to),
      PAGE_SIZE,
      MAX_PAGES
    ),
    fetchPagedRows<HardwareOrderRow>(
      (from, to) =>
        client
          .from("orders")
          .select("id, order_number, customer_name, company_name, fulfillment, payment_method, status, total, created_at")
          .order("created_at", { ascending: false })
          .range(from, to),
      PAGE_SIZE,
      MAX_PAGES
    ),
    fetchPagedRows<HardwareOrderItemRow>(
      (from, to) =>
        client
          .from("order_items")
          .select("id, order_id, product_id, product_name, unit_price, quantity, line_total")
          .order("id", { ascending: true })
          .range(from, to),
      PAGE_SIZE,
      MAX_PAGES
    ),
    fetchPagedRows<HardwareTransactionRow>(
      (from, to) =>
        client
          .from("transactions")
          .select("id, order_id, invoice_number, amount, payment_method, payment_status, created_at")
          .order("created_at", { ascending: false })
          .range(from, to),
      PAGE_SIZE,
      MAX_PAGES
    ),
    client
      .from("inventory_movements")
      .select("id, product_id, movement_type, quantity_change, reference, notes, created_at")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
}

export const getAnyCachedHardwareSnapshot = connector.getAnyCachedSnapshot;

export async function getRecentOrFreshHardwareSnapshot(
  hardwareOrgId?: string,
  maxAgeMs = 15_000
): Promise<ToyotaLiveResult> {
  return connector.getCachedSnapshot(maxAgeMs) ?? fetchHardwareSnapshot(hardwareOrgId);
}

function mapHardwareRaw(results: Awaited<ReturnType<typeof queryHardwareTables>>) {
  const [
    categoriesRes,
    productsRes,
    inventoryRes,
    customersRes,
    ordersRes,
    orderItemsRes,
    transactionsRes,
    movementsRes,
  ] = results;
  return {
    categories: (categoriesRes.data ?? []) as HardwareCategoryRow[],
    products: (productsRes.data ?? []) as HardwareProductRow[],
    inventory: (inventoryRes.data ?? []) as HardwareInventoryRow[],
    customers: (customersRes.data ?? []) as HardwareCustomerRow[],
    orders: (ordersRes.data ?? []) as HardwareOrderRow[],
    orderItems: (orderItemsRes.data ?? []) as HardwareOrderItemRow[],
    transactions: (transactionsRes.data ?? []) as HardwareTransactionRow[],
    movements: (movementsRes.data ?? []) as HardwareMovementRow[],
  };
}

export async function fetchHardwareRawData() {
  const res = await connector.runTables(queryHardwareTables);
  if (!res.ok) return res;
  return { ok: true as const, data: mapHardwareRaw(res.results) };
}

export function fetchHardwareSnapshot(hardwareOrgId?: string): Promise<ToyotaLiveResult> {
  return connector.runSnapshot(queryHardwareTables, (results) =>
    computeHardwareSnapshot(mapHardwareRaw(results), hardwareOrgId ?? "hardware-live")
  );
}
