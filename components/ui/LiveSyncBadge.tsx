"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ToyotaLiveResult } from "@/lib/toyota-metrics";

export type ToyotaStreamStatus = "connecting" | "live" | "reconnecting" | "offline";

export function useToyotaLive(initial: ToyotaLiveResult | null, enabled = true) {
  const [live, setLive] = useState<ToyotaLiveResult | null>(initial);
  const [streamStatus, setStreamStatus] = useState<ToyotaStreamStatus>(
    initial?.connected ? "connecting" : "offline"
  );
  const [refreshing, setRefreshing] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqId = ++seqRef.current;

    setRefreshing(true);
    try {
      const res = await fetch("/api/live/toyota", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (reqId !== seqRef.current) return;
      if (res.ok) {
        const data = (await res.json()) as ToyotaLiveResult;
        setLive(data);
        if (!data.connected) setStreamStatus("offline");
      } else {
        setStreamStatus("offline");
        setLive((prev) =>
          prev
            ? {
                ...prev,
                connected: false,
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
    } finally {
      if (reqId === seqRef.current) {
        setRefreshing(false);
      }
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;

    const es = new EventSource("/api/live/toyota/stream");

    es.addEventListener("status", (event) => {
      try {
        const parsed = JSON.parse((event as MessageEvent).data) as { status: ToyotaStreamStatus };
        setStreamStatus(parsed.status);
      } catch {
        // Ignore malformed status frame.
      }
    });

    es.addEventListener("snapshot", (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as ToyotaLiveResult;
        setLive(data);
        if (!data.connected) setStreamStatus("offline");
      } catch {
        // Ignore malformed snapshot frame.
      }
    });

    es.onerror = () => {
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
  }, [enabled, refresh]);

  return { live, streamStatus, refreshing, refresh };
}

interface LiveSyncBadgeProps {
  live: ToyotaLiveResult | null;
  streamStatus?: ToyotaStreamStatus;
  refreshing: boolean;
  onRefresh: () => void;
  showAdminLink?: boolean;
}

export function LiveSyncBadge({
  live,
  streamStatus = "live",
  refreshing,
  onRefresh,
  showAdminLink = true,
}: LiveSyncBadgeProps) {
  if (!live) return null;

  const timeLabel = new Date(live.fetchedAt).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Manila",
  });

  const label = !live.connected || streamStatus === "offline"
    ? "Toyota sync offline"
    : streamStatus === "reconnecting"
    ? "Reconnecting realtime..."
    : streamStatus === "connecting"
    ? `Connecting realtime · ${timeLabel}`
    : `Realtime · Synced ${timeLabel}`;

  const isHealthy = live.connected && streamStatus === "live";

  return (
    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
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

      <button
        type="button"
        onClick={onRefresh}
        disabled={refreshing}
        className="min-h-[34px] cursor-pointer whitespace-nowrap rounded-full bg-white/[0.05] px-3.5 py-1.5 text-[11px] font-semibold text-[#f4f7fb] ring-1 ring-white/[0.1] transition-all duration-300 hover:bg-white/[0.09] hover:ring-[#f5a524]/40 disabled:opacity-60"
      >
        {refreshing ? "Syncing..." : "Refresh"}
      </button>

      {showAdminLink && (
        <a
          href={live.adminUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-full bg-[#2e200f] px-3.5 py-1.5 text-[11px] font-semibold text-[#f5a524] ring-1 ring-[#f5a524]/30 transition-all duration-300 hover:bg-[#3b2913]"
        >
          <span>Open Toyota Admin</span>
          <span aria-hidden="true">↗</span>
        </a>
      )}
    </div>
  );
}
