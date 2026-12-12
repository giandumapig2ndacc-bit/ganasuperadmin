import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  createToyotaBroadcastHub,
  type ToyotaLiveResult,
  type ToyotaRealtimeEvent,
} from "@/lib/toyota-metrics";

export interface ExternalConnectorConfig {
  urlEnvKey: string;
  serviceRoleEnvKey: string;
  publishableEnvKey: string;
  emailEnvKey: string;
  passwordEnvKey: string;
  adminUrlEnvKey: string;
  defaultAdminUrl: string;
  label: string;
}

export async function authorizeSuperAdminLiveAccess(
  supabase: SupabaseClient,
  orgSlug: string
): Promise<{ ok: true; orgId?: string } | { ok: false; status: 401 | 403; error: string }> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  if (user.app_metadata?.role !== "super_admin") {
    return { ok: false, status: 403, error: "Forbidden" };
  }

  const { data: org } = await supabase
    .from("organizations")
    .select("id")
    .eq("slug", orgSlug)
    .maybeSingle();
  return { ok: true, orgId: org?.id };
}

export function createExternalSupabaseConnector(cfg: ExternalConnectorConfig) {
  // shortcut: in-memory token cache per Node instance; set *_SUPABASE_SERVICE_ROLE_KEY to skip cold-start sign-ins on serverless
  let cachedToken: { accessToken: string; expiresAtMs: number } | null = null;
  let inFlightSignIn: Promise<
    { accessToken: string; expiresAtMs: number } | { error: string }
  > | null = null;
  let latestSnapshotCache: { result: ToyotaLiveResult; atMs: number } | null = null;

  const getAdminUrl = () => process.env[cfg.adminUrlEnvKey]?.trim() || cfg.defaultAdminUrl;

  async function ensureAccessToken(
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
            return { error: error?.message ?? `${cfg.label} Supabase auth failed.` };
          }
          const expiresAtMs =
            (data.session.expires_at ?? Math.floor(Date.now() / 1000) + 3000) * 1000;
          cachedToken = { accessToken: data.session.access_token, expiresAtMs };
          return cachedToken;
        } finally {
          inFlightSignIn = null;
        }
      })();
    }
    return inFlightSignIn;
  }

  async function getRealtimeConfig(): Promise<
    { url: string; apiKey: string; accessToken: string; expiresAtMs?: number } | { error: string }
  > {
    const url = process.env[cfg.urlEnvKey]?.trim();
    const serviceKey = process.env[cfg.serviceRoleEnvKey]?.trim();
    const publishableKey = process.env[cfg.publishableEnvKey]?.trim();

    if (!url) return { error: `${cfg.urlEnvKey} is not configured.` };
    if (serviceKey) return { url, apiKey: serviceKey, accessToken: serviceKey };

    const email = process.env[cfg.emailEnvKey]?.trim();
    const password = process.env[cfg.passwordEnvKey];
    if (!publishableKey || !email || !password) {
      return {
        error: `Configure ${cfg.serviceRoleEnvKey} or ${cfg.label} admin credentials in .env.local.`,
      };
    }

    const tokenRes = await ensureAccessToken(url, publishableKey, email, password);
    if ("error" in tokenRes) return tokenRes;
    return {
      url,
      apiKey: publishableKey,
      accessToken: tokenRes.accessToken,
      expiresAtMs: tokenRes.expiresAtMs,
    };
  }

  async function getClient(): Promise<{ client: SupabaseClient | null; error?: string }> {
    const rtCfg = await getRealtimeConfig();
    if ("error" in rtCfg) {
      return { client: null, error: rtCfg.error };
    }

    const serviceKey = process.env[cfg.serviceRoleEnvKey]?.trim();
    if (serviceKey) {
      return {
        client: createClient(rtCfg.url, rtCfg.apiKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        }),
      };
    }

    return {
      client: createClient(rtCfg.url, rtCfg.apiKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: {
          headers: {
            Authorization: `Bearer ${rtCfg.accessToken}`,
          },
        },
      }),
    };
  }

  async function pingTable(tableName: string, column = "id"): Promise<ToyotaLiveResult> {
    const adminUrl = getAdminUrl();
    const fetchedAt = new Date().toISOString();
    const { client, error } = await getClient();
    if (!client) {
      return { connected: false, fetchedAt, adminUrl, error, snapshot: null };
    }

    try {
      const { error: pingErr } = await client.from(tableName).select(column).limit(1);
      if (pingErr) {
        return { connected: false, fetchedAt, adminUrl, error: pingErr.message, snapshot: null };
      }
      return { connected: true, fetchedAt, adminUrl, snapshot: null };
    } catch (err) {
      return {
        connected: false,
        fetchedAt,
        adminUrl,
        error: err instanceof Error ? err.message : `Failed to ping ${cfg.label} Supabase.`,
        snapshot: null,
      };
    }
  }

  function hasCachedToken() {
    return Boolean(cachedToken) && !process.env[cfg.serviceRoleEnvKey];
  }

  function clearToken() {
    cachedToken = null;
  }

  function getCachedSnapshot(maxAgeMs = 3_000): ToyotaLiveResult | null {
    if (
      latestSnapshotCache &&
      latestSnapshotCache.result.connected &&
      Date.now() - latestSnapshotCache.atMs < maxAgeMs
    ) {
      return latestSnapshotCache.result;
    }
    return null;
  }

  function setCachedSnapshot(result: ToyotaLiveResult) {
    if (result.connected) {
      latestSnapshotCache = { result, atMs: Date.now() };
    }
  }

  return {
    getAdminUrl,
    getRealtimeConfig,
    getClient,
    pingTable,
    hasCachedToken,
    clearToken,
    getCachedSnapshot,
    setCachedSnapshot,
  };
}

export function createExternalRealtimeSubscriber(opts: {
  channelName: string;
  tables: readonly string[];
  getRealtimeConfig: () => Promise<
    { url: string; apiKey: string; accessToken: string } | { error: string }
  >;
  fetchSnapshot: (orgId?: string) => Promise<ToyotaLiveResult>;
}) {
  const RETRY_DELAY_MS = 8_000;
  let activeOrgId: string | undefined;

  const hub = createToyotaBroadcastHub({
    debounceMs: 200,
    fetchSnapshot: () => opts.fetchSnapshot(activeOrgId),
    startUpstream: (onChange, onStatus) => {
      let closed = false;
      let cleanupAttempt: (() => void) | null = null;
      let retryTimer: ReturnType<typeof setTimeout> | null = null;

      const scheduleRetry = () => {
        if (closed || retryTimer) return;
        retryTimer = setTimeout(() => {
          retryTimer = null;
          if (!closed) void connect();
        }, RETRY_DELAY_MS);
      };

      const connect = async () => {
        cleanupAttempt?.();
        cleanupAttempt = null;

        const cfg = await opts.getRealtimeConfig();
        if (closed) return;
        if ("error" in cfg) {
          onStatus("offline");
          scheduleRetry();
          return;
        }

        const rtClient = createClient(cfg.url, cfg.apiKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        await rtClient.realtime.setAuth(cfg.accessToken);
        if (closed) {
          await rtClient.realtime.disconnect();
          return;
        }

        const channel = rtClient.channel(opts.channelName);
        for (const table of opts.tables) {
          channel.on(
            "postgres_changes",
            { event: "*", schema: "public", table },
            () => onChange()
          );
        }

        channel.subscribe((status) => {
          if (closed) return;
          if (status === "SUBSCRIBED") {
            onStatus("live");
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            onStatus("reconnecting");
            scheduleRetry();
          }
        });

        const refreshTimer = setInterval(async () => {
          const nextCfg = await opts.getRealtimeConfig();
          if (!closed && !("error" in nextCfg)) {
            await rtClient.realtime.setAuth(nextCfg.accessToken);
          }
        }, 40 * 60_000);

        cleanupAttempt = () => {
          clearInterval(refreshTimer);
          void rtClient.removeChannel(channel);
          void rtClient.realtime.disconnect();
        };
      };

      void connect();

      return () => {
        closed = true;
        if (retryTimer) {
          clearTimeout(retryTimer);
          retryTimer = null;
        }
        cleanupAttempt?.();
        cleanupAttempt = null;
      };
    },
  });

  return function subscribe(
    orgId: string | undefined,
    listener: (ev: ToyotaRealtimeEvent) => void
  ) {
    if (orgId) activeOrgId = orgId;
    return hub.subscribe(listener);
  };
}
