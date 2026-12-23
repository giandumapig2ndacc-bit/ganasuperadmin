import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { authorizeSuperAdminCheck } from "./routing.ts";
import {
  createToyotaBroadcastHub,
  type ToyotaLiveResult,
  type ToyotaRealtimeEvent,
} from "./toyota-metrics.ts";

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

  const check = authorizeSuperAdminCheck(user);
  if (!check.ok) return check;

  const { data: org } = await supabase
    .from("organizations")
    .select("id")
    .eq("slug", orgSlug)
    .maybeSingle();
  return { ok: true, orgId: org?.id };
}

const EXTERNAL_FETCH_TIMEOUT_MS = 5_000;
const FAILURE_COOLDOWN_MS = 15_000;
const PING_CACHE_TTL_MS = 30_000;

export function createFetchWithTimeout(
  timeoutMs = EXTERNAL_FETCH_TIMEOUT_MS,
  fetchImpl?: typeof fetch
) {
  return (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(
      () =>
        controller.abort(
          new DOMException(`Upstream request timed out after ${Math.round(timeoutMs / 1000)}s`, "AbortError")
        ),
      timeoutMs
    );
    // AbortError (not TimeoutError) ensures @supabase/postgrest-js does not retry 3x with backoff.
    const signal = init?.signal
      ? AbortSignal.any([init.signal, controller.signal])
      : controller.signal;
    return (fetchImpl ?? globalThis.fetch)(input, { ...init, signal }).finally(() =>
      clearTimeout(timer)
    );
  };
}

const fetchWithTimeout = createFetchWithTimeout();

export function createExternalSupabaseConnector(cfg: ExternalConnectorConfig) {
  // shortcut: in-memory token cache per Node instance; set *_SUPABASE_SERVICE_ROLE_KEY to skip cold-start sign-ins on serverless
  let cachedToken: { accessToken: string; expiresAtMs: number } | null = null;
  let inFlightSignIn: Promise<
    { accessToken: string; expiresAtMs: number } | { error: string }
  > | null = null;
  let latestSnapshotCache: { result: ToyotaLiveResult; atMs: number } | null = null;
  let latestFailureCache: { result: ToyotaLiveResult; atMs: number } | null = null;
  let latestPingCache: { result: ToyotaLiveResult; atMs: number } | null = null;
  let inFlightRun: Promise<ToyotaLiveResult> | null = null;

  const getAdminUrl = () => process.env[cfg.adminUrlEnvKey]?.trim() || cfg.defaultAdminUrl;

  async function ensureAccessToken(
    url: string,
    publishableKey: string,
    email: string,
    password: string,
    forceRefresh = false
  ): Promise<{ accessToken: string; expiresAtMs: number } | { error: string }> {
    if (!forceRefresh && cachedToken && Date.now() < cachedToken.expiresAtMs - 60_000) {
      return cachedToken;
    }
    if (!inFlightSignIn) {
      inFlightSignIn = (async () => {
        try {
          const authClient = createClient(url, publishableKey, {
            auth: { persistSession: false, autoRefreshToken: false },
            global: { fetch: fetchWithTimeout },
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

  async function getRealtimeConfig(forceRefresh = false): Promise<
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

    const tokenRes = await ensureAccessToken(url, publishableKey, email, password, forceRefresh);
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
          global: { fetch: fetchWithTimeout },
        }),
      };
    }

    return {
      client: createClient(rtCfg.url, rtCfg.apiKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: {
          fetch: fetchWithTimeout,
          headers: {
            Authorization: `Bearer ${rtCfg.accessToken}`,
          },
        },
      }),
    };
  }

  async function pingTable(tableName: string, column = "id"): Promise<ToyotaLiveResult> {
    if (latestPingCache) {
      const ttl = latestPingCache.result.connected ? PING_CACHE_TTL_MS : FAILURE_COOLDOWN_MS;
      if (Date.now() - latestPingCache.atMs < ttl) {
        return latestPingCache.result;
      }
    }
    const adminUrl = getAdminUrl();
    const fetchedAt = new Date().toISOString();
    const res = await runTables((client) =>
      Promise.all([client.from(tableName).select(column).limit(1)])
    );
    const result: ToyotaLiveResult = res.ok
      ? { connected: true, fetchedAt, adminUrl, snapshot: null }
      : { connected: false, fetchedAt, adminUrl, error: res.error, snapshot: null };
    latestPingCache = { result, atMs: Date.now() };
    return result;
  }

  function hasCachedToken() {
    return Boolean(cachedToken) && !process.env[cfg.serviceRoleEnvKey];
  }

  function clearToken() {
    cachedToken = null;
  }

  function getCachedSnapshot(maxAgeMs = 15_000): ToyotaLiveResult | null {
    if (
      latestSnapshotCache &&
      latestSnapshotCache.result.connected &&
      Date.now() - latestSnapshotCache.atMs < maxAgeMs
    ) {
      return { ...latestSnapshotCache.result, stale: false };
    }
    return null;
  }

  function getAnyCachedSnapshot(maxFreshMs = 15_000): ToyotaLiveResult | null {
    if (latestSnapshotCache?.result.connected) {
      const isStale = Date.now() - latestSnapshotCache.atMs >= maxFreshMs;
      return { ...latestSnapshotCache.result, stale: isStale };
    }
    // Brief cooldown after an upstream timeout/error so repeat SSR navigations do not stall back-to-back.
    if (latestFailureCache && Date.now() - latestFailureCache.atMs < FAILURE_COOLDOWN_MS) {
      return { ...latestFailureCache.result, stale: true };
    }
    return null;
  }

  function setCachedSnapshot(result: ToyotaLiveResult) {
    const now = Date.now();
    if (result.connected) {
      latestSnapshotCache = { result: { ...result, stale: false }, atMs: now };
      latestPingCache = { result: { ...result, stale: false, snapshot: null }, atMs: now };
      latestFailureCache = null;
    } else {
      latestFailureCache = { result, atMs: now };
      latestPingCache = { result, atMs: now };
    }
  }

  async function runTables<T extends Array<{ error: { code?: string; message: string } | null }>>(
    queryTables: (client: SupabaseClient) => Promise<T>
  ): Promise<{ ok: true; results: T } | { ok: false; error: string }> {
    const { client, error } = await getClient();
    if (!client) {
      return { ok: false, error: error ?? `${cfg.label} Supabase unavailable.` };
    }
    try {
      let results = await queryTables(client);

      const firstErr = results.find((r) => r.error)?.error;
      const isAuthErr =
        firstErr &&
        (firstErr.code === "PGRST301" || /jwt|expired|unauthorized/i.test(firstErr.message));
      if (isAuthErr && hasCachedToken()) {
        clearToken();
        const retry = await getClient();
        if (!retry.client) {
          return { ok: false, error: retry.error ?? firstErr.message };
        }
        results = await queryTables(retry.client);
      }

      const queryErr = results.find((r) => r.error)?.error;
      if (queryErr) {
        return { ok: false, error: queryErr.message };
      }
      return { ok: true, results };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : `Failed to connect to ${cfg.label} Supabase.`,
      };
    }
  }

  function runSnapshot<T extends Array<{ error: { code?: string; message: string } | null }>>(
    queryTables: (client: SupabaseClient) => Promise<T>,
    buildSnapshot: (results: T) => NonNullable<ToyotaLiveResult["snapshot"]>
  ): Promise<ToyotaLiveResult> {
    if (inFlightRun) return inFlightRun;

    inFlightRun = (async () => {
      const adminUrl = getAdminUrl();
      const fetchedAt = new Date().toISOString();
      const res = await runTables(queryTables);
      if (!res.ok) {
        const fail: ToyotaLiveResult = {
          connected: false,
          fetchedAt,
          adminUrl,
          error: res.error,
          snapshot: null,
        };
        setCachedSnapshot(fail);
        return fail;
      }

      const okResult: ToyotaLiveResult = {
        connected: true,
        stale: false,
        fetchedAt,
        adminUrl,
        snapshot: buildSnapshot(res.results),
      };
      setCachedSnapshot(okResult);
      return okResult;
    })().finally(() => {
      inFlightRun = null;
    });

    return inFlightRun;
  }

  return {
    getAdminUrl,
    getRealtimeConfig,
    pingTable,
    getCachedSnapshot,
    getAnyCachedSnapshot,
    runTables,
    runSnapshot,
  };
}

export function createExternalRealtimeSubscriber(opts: {
  channelName: string;
  tables: readonly string[];
  getRealtimeConfig: (forceRefresh?: boolean) => Promise<
    { url: string; apiKey: string; accessToken: string; expiresAtMs?: number } | { error: string }
  >;
  fetchSnapshot: (orgId?: string) => Promise<ToyotaLiveResult>;
  retryDelayMs?: number;
  idleGraceMs?: number;
  createRealtimeClient?: (
    url: string,
    apiKey: string
  ) => Pick<SupabaseClient, "channel" | "removeChannel" | "realtime">;
}) {
  const retryDelayMs = opts.retryDelayMs ?? 8_000;
  const makeRealtimeClient =
    opts.createRealtimeClient ??
    ((url: string, apiKey: string) =>
      createClient(url, apiKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      }));
  let boundOrgId: string | undefined;

  const hub = createToyotaBroadcastHub({
    // Coalesce multi-table checkouts into a single external fetch per burst; keep WS warm across 50s SSE rotation.
    debounceMs: 600,
    idleGraceMs: opts.idleGraceMs ?? 10_000,
    fetchSnapshot: () => opts.fetchSnapshot(boundOrgId),
    startUpstream: (onChange, onStatus) => {
      let closed = false;
      let cleanupAttempt: (() => void) | null = null;
      let retryTimer: ReturnType<typeof setTimeout> | null = null;

      const scheduleRetry = () => {
        if (closed || retryTimer) return;
        retryTimer = setTimeout(() => {
          retryTimer = null;
          if (!closed) void connect();
        }, retryDelayMs);
      };

      const connect = async () => {
        cleanupAttempt?.();
        cleanupAttempt = null;

        try {
          const cfg = await opts.getRealtimeConfig();
          if (closed) return;
          if ("error" in cfg) {
            onStatus("offline");
            scheduleRetry();
            return;
          }

          const rtClient = makeRealtimeClient(cfg.url, cfg.apiKey);
          await rtClient.realtime.setAuth(cfg.accessToken);
          if (closed) {
            await rtClient.realtime.disconnect();
            return;
          }

          // removeChannel() fires CLOSED on this callback; ignore it once this attempt is torn down, or every retry re-arms another retry.
          let attemptClosed = false;
          const channel = rtClient.channel(opts.channelName);
          for (const table of opts.tables) {
            channel.on(
              "postgres_changes",
              { event: "*", schema: "public", table },
              () => onChange()
            );
          }

          channel.subscribe((status) => {
            if (closed || attemptClosed) return;
            if (status === "SUBSCRIBED") {
              if (retryTimer) {
                clearTimeout(retryTimer);
                retryTimer = null;
              }
              onStatus("live");
            } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
              onStatus("reconnecting");
              scheduleRetry();
            }
          });

          const refreshTimer = cfg.expiresAtMs
            ? setInterval(async () => {
                try {
                  const nextCfg = await opts.getRealtimeConfig(true);
                  if (closed || attemptClosed) return;
                  if ("error" in nextCfg) {
                    onStatus("reconnecting");
                    scheduleRetry();
                    return;
                  }
                  await rtClient.realtime.setAuth(nextCfg.accessToken);
                } catch {
                  if (!closed && !attemptClosed) {
                    onStatus("reconnecting");
                    scheduleRetry();
                  }
                }
              }, 40 * 60_000)
            : null;

          cleanupAttempt = () => {
            attemptClosed = true;
            if (refreshTimer) clearInterval(refreshTimer);
            void rtClient.removeChannel(channel);
            void rtClient.realtime.disconnect();
          };
        } catch {
          if (!closed) {
            onStatus("reconnecting");
            scheduleRetry();
          }
        }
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
    if (!boundOrgId && orgId) boundOrgId = orgId;
    return hub.subscribe(listener);
  };
}
