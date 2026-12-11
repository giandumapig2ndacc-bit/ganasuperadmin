import { createClient } from "@supabase/supabase-js";
import { fetchToyotaSnapshot, getToyotaRealtimeConfig } from "@/lib/toyota";
import { createToyotaBroadcastHub, type ToyotaRealtimeEvent } from "@/lib/toyota-metrics";

const TOYOTA_TABLES = [
  "vehicles",
  "units",
  "customers",
  "sales",
  "test_drives",
  "inquiries_services",
  "activity_log",
] as const;

const RETRY_DELAY_MS = 8_000;
let activeOrgId: string | undefined;

const hub = createToyotaBroadcastHub({
  debounceMs: 200,
  fetchSnapshot: () => fetchToyotaSnapshot(activeOrgId),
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

      const cfg = await getToyotaRealtimeConfig();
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

      const channel = rtClient.channel("toyota-superadmin-realtime");
      for (const table of TOYOTA_TABLES) {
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
        const nextCfg = await getToyotaRealtimeConfig();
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

export function subscribeToyotaRealtime(
  toyotaOrgId: string | undefined,
  listener: (ev: ToyotaRealtimeEvent) => void
) {
  if (toyotaOrgId) activeOrgId = toyotaOrgId;
  return hub.subscribe(listener);
}
