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

// shortcut: capped at 10,000 rows per table; move rollups to a SQL RPC if Hardware exceeds 10k rows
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

export async function getRecentOrFreshHardwareSnapshot(
  hardwareOrgId?: string,
  maxAgeMs = 3_000
): Promise<ToyotaLiveResult> {
  return connector.getCachedSnapshot(maxAgeMs) ?? fetchHardwareSnapshot(hardwareOrgId);
}

export async function fetchHardwareSnapshot(hardwareOrgId?: string): Promise<ToyotaLiveResult> {
  const adminUrl = connector.getAdminUrl();
  const fetchedAt = new Date().toISOString();

  const { client, error } = await connector.getClient();
  if (!client) {
    return { connected: false, fetchedAt, adminUrl, error, snapshot: null };
  }

  try {
    let results = await queryHardwareTables(client);

    const firstErr = results.find((r) => r.error)?.error;
    const isAuthErr =
      firstErr &&
      (firstErr.code === "PGRST301" || /jwt|expired|unauthorized/i.test(firstErr.message));
    if (isAuthErr && connector.hasCachedToken()) {
      connector.clearToken();
      const retry = await connector.getClient();
      if (retry.client) {
        results = await queryHardwareTables(retry.client);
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

    const snapshot = computeHardwareSnapshot(
      {
        categories: (categoriesRes.data ?? []) as HardwareCategoryRow[],
        products: (productsRes.data ?? []) as HardwareProductRow[],
        inventory: (inventoryRes.data ?? []) as HardwareInventoryRow[],
        customers: (customersRes.data ?? []) as HardwareCustomerRow[],
        orders: (ordersRes.data ?? []) as HardwareOrderRow[],
        orderItems: (orderItemsRes.data ?? []) as HardwareOrderItemRow[],
        transactions: (transactionsRes.data ?? []) as HardwareTransactionRow[],
        movements: (movementsRes.data ?? []) as HardwareMovementRow[],
      },
      hardwareOrgId ?? "hardware-live"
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
      error: err instanceof Error ? err.message : "Failed to connect to Iron Stock Supabase.",
      snapshot: null,
    };
  }
}
