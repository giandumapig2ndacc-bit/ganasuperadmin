import { createClient, type SupabaseClient } from "@supabase/supabase-js";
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

const DEFAULT_TOYOTA_ADMIN_URL = "https://toyotaadealershipadmin.vercel.app";

// shortcut: in-memory token cache per Node instance; set TOYOTA_SUPABASE_SERVICE_ROLE_KEY to skip cold-start sign-ins on serverless
let cachedToken: { accessToken: string; expiresAtMs: number } | null = null;
let inFlightSignIn: Promise<{ accessToken: string; expiresAtMs: number } | { error: string }> | null =
  null;
let latestSnapshotCache: { result: ToyotaLiveResult; atMs: number } | null = null;

async function ensureToyotaAccessToken(
  url: string,
  publishableKey: string,
  email: string,
  password: string
): Promise<{ accessToken: string; expiresAtMs: number } | { error: string }> {
  if (cachedToken && Date.now() < cachedToken.expiresAtMs - 60_000) {
    return cachedToken;
  }
  if (!inFlightSignIn) {
    inFlightSignIn = (async () => {
      try {
        const authClient = createClient(url, publishableKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data, error } = await authClient.auth.signInWithPassword({ email, password });
        if (error || !data.session?.access_token) {
          cachedToken = null;
          return { error: error?.message ?? "Toyota Supabase auth failed." };
        }
        const expiresAtMs = (data.session.expires_at ?? Math.floor(Date.now() / 1000) + 3000) * 1000;
        cachedToken = { accessToken: data.session.access_token, expiresAtMs };
        return cachedToken;
      } finally {
        inFlightSignIn = null;
      }
    })();
  }
  return inFlightSignIn;
}

export async function getToyotaRealtimeConfig(): Promise<
  { url: string; apiKey: string; accessToken: string; expiresAtMs?: number } | { error: string }
> {
  const url = process.env.TOYOTA_SUPABASE_URL?.trim();
  const serviceKey = process.env.TOYOTA_SUPABASE_SERVICE_ROLE_KEY?.trim();
  const publishableKey = process.env.TOYOTA_SUPABASE_PUBLISHABLE_KEY?.trim();

  if (!url) return { error: "TOYOTA_SUPABASE_URL is not configured." };
  if (serviceKey) return { url, apiKey: serviceKey, accessToken: serviceKey };

  const email = process.env.TOYOTA_ADMIN_EMAIL?.trim();
  const password = process.env.TOYOTA_ADMIN_PASSWORD;
  if (!publishableKey || !email || !password) {
    return {
      error: "Configure TOYOTA_SUPABASE_SERVICE_ROLE_KEY or Toyota admin credentials in .env.local.",
    };
  }

  const tokenRes = await ensureToyotaAccessToken(url, publishableKey, email, password);
  if ("error" in tokenRes) return tokenRes;
  return { url, apiKey: publishableKey, accessToken: tokenRes.accessToken, expiresAtMs: tokenRes.expiresAtMs };
}

async function getToyotaClient(): Promise<{ client: SupabaseClient | null; error?: string }> {
  const cfg = await getToyotaRealtimeConfig();
  if ("error" in cfg) {
    return { client: null, error: cfg.error };
  }

  const serviceKey = process.env.TOYOTA_SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serviceKey) {
    return {
      client: createClient(cfg.url, cfg.apiKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      }),
    };
  }

  return {
    client: createClient(cfg.url, cfg.apiKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        headers: {
          Authorization: `Bearer ${cfg.accessToken}`,
        },
      },
    }),
  };
}

// shortcut: capped at 10,000 rows per table; move rollups to a SQL RPC if Toyota exceeds 10k sales
const MAX_PAGES = 10;
const PAGE_SIZE = 1000;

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

export async function authorizeToyotaAccess(
  supabase: SupabaseClient
): Promise<{ ok: true; toyotaOrgId?: string } | { ok: false; status: 401 | 403; error: string }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  if (user.app_metadata?.role === "super_admin") {
    const { data: toyotaOrg } = await supabase
      .from("organizations")
      .select("id")
      .eq("slug", "toyota-dealership")
      .maybeSingle();
    return { ok: true, toyotaOrgId: toyotaOrg?.id };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("organization_id, organizations(slug)")
    .eq("id", user.id)
    .single();
  const orgData = profile?.organizations as unknown as { slug: string } | null;
  if (orgData?.slug !== "toyota-dealership") {
    return { ok: false, status: 403, error: "Forbidden" };
  }
  return { ok: true, toyotaOrgId: profile?.organization_id ?? undefined };
}

export async function pingToyotaConnection(): Promise<ToyotaLiveResult> {
  const adminUrl = process.env.TOYOTA_ADMIN_URL?.trim() || DEFAULT_TOYOTA_ADMIN_URL;
  const fetchedAt = new Date().toISOString();

  const { client, error } = await getToyotaClient();
  if (!client) {
    return { connected: false, fetchedAt, adminUrl, error, snapshot: null };
  }

  try {
    const { error: pingErr } = await client.from("vehicles").select("id").limit(1);
    if (pingErr) {
      return { connected: false, fetchedAt, adminUrl, error: pingErr.message, snapshot: null };
    }
    return { connected: true, fetchedAt, adminUrl, snapshot: null };
  } catch (err) {
    return {
      connected: false,
      fetchedAt,
      adminUrl,
      error: err instanceof Error ? err.message : "Failed to ping Toyota Supabase.",
      snapshot: null,
    };
  }
}

export async function getRecentOrFreshToyotaSnapshot(
  toyotaOrgId?: string,
  maxAgeMs = 3_000
): Promise<ToyotaLiveResult> {
  if (
    latestSnapshotCache &&
    latestSnapshotCache.result.connected &&
    Date.now() - latestSnapshotCache.atMs < maxAgeMs
  ) {
    return latestSnapshotCache.result;
  }
  return fetchToyotaSnapshot(toyotaOrgId);
}

export async function fetchToyotaSnapshot(toyotaOrgId?: string): Promise<ToyotaLiveResult> {
  const adminUrl = process.env.TOYOTA_ADMIN_URL?.trim() || DEFAULT_TOYOTA_ADMIN_URL;
  const fetchedAt = new Date().toISOString();

  const { client, error } = await getToyotaClient();
  if (!client) {
    return { connected: false, fetchedAt, adminUrl, error, snapshot: null };
  }

  try {
    let results = await queryToyotaTables(client);

    // If cached JWT expired early, clear cache and retry once.
    const firstErr = results.find((r) => r.error)?.error;
    const isAuthErr =
      firstErr &&
      (firstErr.code === "PGRST301" || /jwt|expired|unauthorized/i.test(firstErr.message));
    if (isAuthErr && cachedToken && !process.env.TOYOTA_SUPABASE_SERVICE_ROLE_KEY) {
      cachedToken = null;
      const retry = await getToyotaClient();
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
    latestSnapshotCache = { result: okResult, atMs: Date.now() };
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
