"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { mergeLiveUpdate, type ToyotaLiveResult } from "@/lib/toyota-metrics";

export type ToyotaStreamStatus = "connecting" | "live" | "reconnecting" | "offline";

export function useLiveFeed(
  streamUrl: string,
  refreshUrl: string,
  initial: ToyotaLiveResult | null,
  enabled = true
) {
  const [live, setLive] = useState<ToyotaLiveResult | null>(initial);
  const [streamStatus, setStreamStatus] = useState<ToyotaStreamStatus>(
    initial?.connected ? "connecting" : "offline"
  );
  const [refreshing, setRefreshing] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);
  const prevStreamUrlRef = useRef(streamUrl);

  useEffect(() => {
    if (prevStreamUrlRef.current !== streamUrl) {
      prevStreamUrlRef.current = streamUrl;
      setLive(initial);
      setStreamStatus(initial?.connected ? "connecting" : "offline");
    }
  }, [streamUrl, initial]);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqId = ++seqRef.current;

    setRefreshing(true);
    try {
      const res = await fetch(refreshUrl, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (reqId !== seqRef.current) return;
      if (res.ok) {
        const data = (await res.json()) as ToyotaLiveResult;
        setLive((prev) => mergeLiveUpdate(prev, data));
        setStreamStatus((prev) => (!data.connected ? "offline" : prev === "offline" ? "live" : prev));
      } else {
        setStreamStatus("offline");
        setLive((prev) =>
          prev
            ? {
                ...prev,
                stale: Boolean(prev.snapshot),
                connected: Boolean(prev.snapshot),
                error:
                  res.status === 401
                    ? "Session expired. Please sign in again."
                    : `Sync error (${res.status})`,
              }
            : prev
        );
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      setStreamStatus("offline");
      setLive((prev) =>
        prev
          ? {
              ...prev,
              stale: Boolean(prev.snapshot),
              connected: Boolean(prev.snapshot),
              error: "Network error while refreshing live feed.",
            }
          : prev
      );
    } finally {
      if (reqId === seqRef.current) {
        setRefreshing(false);
      }
    }
  }, [enabled, refreshUrl]);

  useEffect(() => {
    if (!enabled) return;

    let rotating = false;
    const es = new EventSource(streamUrl);

    es.addEventListener("rotate", () => {
      rotating = true;
    });

    es.addEventListener("status", (event) => {
      rotating = false;
      try {
        const parsed = JSON.parse((event as MessageEvent).data) as { status: ToyotaStreamStatus };
        setStreamStatus(parsed.status);
      } catch {
        // Ignore malformed status frame.
      }
    });

    es.addEventListener("snapshot", (event) => {
      rotating = false;
      try {
        const data = JSON.parse((event as MessageEvent).data) as ToyotaLiveResult;
        setLive((prev) => mergeLiveUpdate(prev, data));
        setStreamStatus((prev) =>
          !data.connected ? "offline" : prev === "offline" || prev === "reconnecting" ? "live" : prev
        );
      } catch {
        // Ignore malformed snapshot frame.
      }
    });

    es.onerror = () => {
      if (rotating) {
        rotating = false;
        return;
      }
      setStreamStatus((prev) => (prev === "offline" ? "offline" : "reconnecting"));
    };

    const onOnline = () => {
      void refresh();
    };
    window.addEventListener("online", onOnline);

    return () => {
      window.removeEventListener("online", onOnline);
      es.close();
      abortRef.current?.abort();
    };
  }, [enabled, refresh, streamUrl]);

  return { live, streamStatus, refreshing, refresh };
}

export function useToyotaLive(initial: ToyotaLiveResult | null, enabled = true) {
  return useLiveFeed("/api/live/toyota/stream", "/api/live/toyota", initial, enabled);
}

export function useHardwareLive(initial: ToyotaLiveResult | null, enabled = true) {
  return useLiveFeed("/api/live/hardware/stream", "/api/live/hardware", initial, enabled);
}

export function useFoodLive(initial: ToyotaLiveResult | null, enabled = true) {
  return useLiveFeed("/api/live/food/stream", "/api/live/food", initial, enabled);
}

interface LiveSyncBadgeProps {
  live: ToyotaLiveResult | null;
  streamStatus?: ToyotaStreamStatus;
  refreshing: boolean;
  onRefresh: () => void;
  showAdminLink?: boolean;
  showRefresh?: boolean;
  feedName?: string;
  adminLabel?: string;
}

export function LiveSyncBadge({
  live,
  streamStatus = "live",
  refreshing,
  onRefresh,
  showAdminLink = true,
  showRefresh = true,
  feedName,
  adminLabel = "Open Toyota Admin",
}: LiveSyncBadgeProps) {
  if (!live) return null;

  const timeLabel = new Date(live.fetchedAt).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Manila",
  });

  const prefix = feedName ? `${feedName} · ` : "";
  const isStaleCache = Boolean(live.stale && live.snapshot);
  const label = !live.connected && !isStaleCache
    ? `${feedName ?? "Live"} sync offline`
    : isStaleCache
    ? `${prefix}Cached · ${timeLabel}`
    : streamStatus === "offline"
    ? `${feedName ?? "Live"} sync offline`
    : streamStatus === "reconnecting"
    ? `${prefix}Reconnecting...`
    : streamStatus === "connecting"
    ? `${prefix}Connecting · ${timeLabel}`
    : `${prefix}Realtime · ${timeLabel}`;

  const isHealthy = live.connected && !isStaleCache && streamStatus === "live";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        title={live.error ?? "Subscribed to live Supabase Realtime stream (zero polling)"}
        className={`inline-flex min-h-[34px] items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-medium ring-1 ${
          isHealthy
            ? "bg-[#0f2f25] text-[#32d583] ring-[#32d583]/30"
            : "bg-[#2e200f] text-[#f5a524] ring-[#f5a524]/30"
        }`}
      >
        <span
          className={`size-2 shrink-0 rounded-full ${
            isHealthy ? "animate-pulse bg-[#32d583]" : "bg-[#f5a524]"
          }`}
        />
        <span className="font-mono text-[10.5px]">{label}</span>
      </span>

      {showRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="min-h-[34px] cursor-pointer whitespace-nowrap rounded-full bg-white/[0.05] px-3.5 py-1.5 text-[11px] font-semibold text-[#f4f7fb] ring-1 ring-white/[0.1] transition-all duration-300 hover:bg-white/[0.09] hover:ring-[#f5a524]/40 disabled:opacity-60"
        >
          {refreshing ? "Syncing..." : "Refresh"}
        </button>
      )}

      {showAdminLink && (
        <a
          href={live.adminUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-full bg-[#2e200f] px-3.5 py-1.5 text-[11px] font-semibold text-[#f5a524] ring-1 ring-[#f5a524]/30 transition-all duration-300 hover:bg-[#3b2913]"
        >
          <span>{adminLabel}</span>
          <span aria-hidden="true">↗</span>
        </a>
      )}
    </div>
  );
}
