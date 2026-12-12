"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  OlapQueryConfig,
  OlapQueryResult,
  OlapRefreshRun,
  OlapSubsidiarySyncEntry,
} from "@/lib/olap-etl";

export function useOlapQuery(
  initialConfig: OlapQueryConfig,
  initialResult: OlapQueryResult | null,
  initialLastRun: OlapRefreshRun | null
) {
  const [config, setConfig] = useState<OlapQueryConfig>(initialConfig);
  const [result, setResult] = useState<OlapQueryResult | null>(initialResult);
  const [facets, setFacets] = useState(initialResult?.facets ?? {});
  const [lastRun, setLastRun] = useState<OlapRefreshRun | null>(initialLastRun);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);
  const skipFirstRef = useRef(Boolean(initialResult));

  const runQuery = useCallback(async (cfg: OlapQueryConfig, includeFacets = false) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqId = ++seqRef.current;

    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/olap/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...cfg, include_facets: includeFacets }),
        signal: controller.signal,
      });
      if (reqId !== seqRef.current) return;
      const body = await res.json();
      if (!res.ok) {
        setError(body?.error ?? `OLAP query failed (${res.status})`);
        return;
      }
      const typed = body as OlapQueryResult;
      if (typed.facets) setFacets(typed.facets);
      setResult(typed);
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      setError("Network error while querying sales cube.");
    } finally {
      if (reqId === seqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (skipFirstRef.current) {
      skipFirstRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      void runQuery(config);
    }, 120);
    return () => clearTimeout(timer);
  }, [config, runQuery]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const refreshCube = useCallback(async (): Promise<{
    ok: boolean;
    factRows?: number;
    error?: string;
    subsidiaryStatus?: Record<string, OlapSubsidiarySyncEntry>;
  }> => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await fetch("/api/olap/refresh", { method: "POST" });
      const body = await res.json();
      if (!res.ok || !body?.ok) {
        const msg = body?.error ?? `Cube refresh failed (${res.status})`;
        setError(msg);
        return { ok: false, error: msg, subsidiaryStatus: body?.subsidiary_status };
      }
      setLastRun({
        id: Date.now(),
        refreshed_at: body.refreshed_at ?? new Date().toISOString(),
        fact_rows: Number(body.fact_rows ?? 0),
        subsidiary_status: body.subsidiary_status ?? {},
        duration_ms: Number(body.duration_ms ?? 0),
      });
      await runQuery(config, true);
      return {
        ok: true,
        factRows: Number(body.fact_rows ?? 0),
        subsidiaryStatus: body.subsidiary_status,
      };
    } catch {
      const msg = "Network error while refreshing sales cube.";
      setError(msg);
      return { ok: false, error: msg };
    } finally {
      setRefreshing(false);
    }
  }, [config, runQuery]);

  return {
    config,
    setConfig,
    result,
    facets,
    lastRun,
    loading,
    refreshing,
    error,
    runQuery,
    refreshCube,
  };
}
