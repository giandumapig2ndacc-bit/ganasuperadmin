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

let activeOrgId: string | undefined;

const hub = createToyotaBroadcastHub({
  debounceMs: 200,
  fetchSnapshot: () => fetchToyotaSnapshot(activeOrgId),
  startUpstream: (onChange, onStatus) => {
    let closed = false;
    let cleanupChannel: (() => void) | null = null;
    let refreshTimer: ReturnType<typeof setInterval> | null = null;

    void (async () => {
      const cfg = await getToyotaRealtimeConfig();
      if (closed) return;
      if ("error" in cfg) {
        onStatus("offline");
        return;
      }

      const rtClient = createClient(cfg.url, cfg.apiKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      await rtClient.realtime.setAuth(cfg.accessToken);
      if (closed) return;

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
        if (status === "SUBSCRIBED") onStatus("live");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          onStatus("reconnecting");
        }
      });

      // Keep upstream Realtime JWT fresh every 40 minutes for long-lived tabs.
      refreshTimer = setInterval(async () => {
        const nextCfg = await getToyotaRealtimeConfig();
        if (!closed && !("error" in nextCfg)) {
          await rtClient.realtime.setAuth(nextCfg.accessToken);
        }
      }, 40 * 60_000);

      cleanupChannel = () => {
        void rtClient.removeChannel(channel);
      };
    })();

    return () => {
      closed = true;
      if (refreshTimer) clearInterval(refreshTimer);
      cleanupChannel?.();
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
