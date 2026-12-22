"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  OlapQueryConfig,
  OlapQueryResult,
  OlapRefreshRun,
  OlapSubsidiarySyncEntry,
} from "@/lib/olap-etl";

function pickServerPayload(cfg: OlapQueryConfig) {
  return {
    measures: cfg.measures,
    row_dims: cfg.row_dims,
    col_dims: cfg.col_dims,
    filters: cfg.filters,
    mode: cfg.mode,
    top_n: cfg.top_n,
    compare: cfg.compare,
  };
}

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
  const latestPayloadRef = useRef(pickServerPayload(initialConfig));

  // Only server-side query fields trigger /api/olap/query; chartType and heatmap stay client-only.
  const { measures, row_dims, col_dims, filters, mode, top_n, compare } = config;
  const serverQueryKey = useMemo(
    () => JSON.stringify({ measures, row_dims, col_dims, filters, mode, top_n, compare }),
    [measures, row_dims, col_dims, filters, mode, top_n, compare]
  );

  const runQuery = useCallback(
    async (payload: ReturnType<typeof pickServerPayload>, includeFacets = false) => {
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
          body: JSON.stringify({ ...payload, include_facets: includeFacets }),
          signal: controller.signal,
        });
        if (reqId !== seqRef.current) return;
        const body = await res.json();
        if (!res.ok) {
          setError(body?.error ?? `Could not load sales report (${res.status})`);
          return;
        }
        const typed = body as OlapQueryResult;
        if (typed.facets) setFacets(typed.facets);
        setResult(typed);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setError("Network error while loading sales data.");
      } finally {
        if (reqId === seqRef.current) setLoading(false);
      }
    },
    []
  );

  const prevFacetScopeRef = useRef(
    JSON.stringify({
      org_name: initialConfig.filters?.org_name ?? null,
      sector: initialConfig.filters?.sector ?? null,
    })
  );

  useEffect(() => {
    const payload = JSON.parse(serverQueryKey) as ReturnType<typeof pickServerPayload>;
    latestPayloadRef.current = payload;
    if (skipFirstRef.current) {
      skipFirstRef.current = false;
      return;
    }
    const nextFacetScope = JSON.stringify({
      org_name: payload.filters?.org_name ?? null,
      sector: payload.filters?.sector ?? null,
    });
    const refreshFacets = nextFacetScope !== prevFacetScopeRef.current;
    prevFacetScopeRef.current = nextFacetScope;

    const timer = setTimeout(() => {
      void runQuery(payload, refreshFacets);
    }, 120);
    return () => clearTimeout(timer);
  }, [serverQueryKey, runQuery]);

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
        const msg = body?.error ?? `Refresh failed (${res.status})`;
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
      await runQuery(latestPayloadRef.current, true);
      return {
        ok: true,
        factRows: Number(body.fact_rows ?? 0),
        subsidiaryStatus: body.subsidiary_status,
      };
    } catch {
      const msg = "Network error while refreshing sales data.";
      setError(msg);
      return { ok: false, error: msg };
    } finally {
      setRefreshing(false);
    }
  }, [runQuery]);

  return {
    config,
    setConfig,
    result,
    facets,
    lastRun,
    loading,
    refreshing,
    error,
    refreshCube,
  };
}
