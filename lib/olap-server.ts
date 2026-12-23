import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchFoodRawData } from "@/lib/food";
import { computeFoodSnapshot } from "@/lib/food-metrics";
import { fetchHardwareRawData } from "@/lib/hardware";
import { computeHardwareSnapshot } from "@/lib/hardware-metrics";
import {
  normalizeFoodForOlap,
  normalizeHardwareForOlap,
  normalizeSnapshotFallbackForOlap,
  normalizeToyotaForOlap,
  type OlapQueryConfig,
  type OlapQueryResult,
  type OlapRefreshRun,
  type OlapSavedView,
  type OlapStagingRow,
  type OlapSubsidiarySyncEntry,
} from "@/lib/olap-etl";
import { loadDbSnapshots, syncOrgProducts } from "@/lib/snapshot-cache";
import { fetchToyotaRawData } from "@/lib/toyota";
import { computeToyotaSnapshot } from "@/lib/toyota-metrics";

const SUBSIDIARY_META = {
  "toyota-dealership": { name: "Toyota Dealership", sector: "Automotive", accent: "#f5a524" },
  "hardware-services": { name: "Hardware Services", sector: "Hardware & Construction", accent: "#60a5fa" },
  "the-hungry-moon": { name: "The Hungry Moon", sector: "Culinary & Hospitality", accent: "#f97316" },
} as const;

type OlapCubeRefreshResult = {
  ok: boolean;
  refreshed_at?: string;
  fact_rows?: number;
  subsidiary_status: Record<string, OlapSubsidiarySyncEntry>;
  duration_ms: number;
  error?: string;
};

let inFlightRefresh: Promise<OlapCubeRefreshResult> | null = null;

export function runOlapCubeRefresh(supabase: SupabaseClient): Promise<OlapCubeRefreshResult> {
  if (inFlightRefresh) return inFlightRefresh;
  const run = executeOlapCubeRefresh(supabase).finally(() => {
    if (inFlightRefresh === run) inFlightRefresh = null;
  });
  inFlightRefresh = run;
  return run;
}

async function executeOlapCubeRefresh(supabase: SupabaseClient): Promise<OlapCubeRefreshResult> {
  const startedAt = Date.now();
  const [toyotaRaw, hardwareRaw, foodRaw, dbSnapshots, toyotaCnt, hardwareCnt, foodCnt] =
    await Promise.all([
      fetchToyotaRawData(),
      fetchHardwareRawData(),
      fetchFoodRawData(),
      loadDbSnapshots(supabase),
      supabase
        .from("sa_etl_staging_sales")
        .select("*", { count: "exact", head: true })
        .eq("org_slug", "toyota-dealership"),
      supabase
        .from("sa_etl_staging_sales")
        .select("*", { count: "exact", head: true })
        .eq("org_slug", "hardware-services"),
      supabase
        .from("sa_etl_staging_sales")
        .select("*", { count: "exact", head: true })
        .eq("org_slug", "the-hungry-moon"),
    ]);

  const stagedCountByOrg = new Map<string, number>([
    ["toyota-dealership", toyotaCnt.count ?? 0],
    ["hardware-services", hardwareCnt.count ?? 0],
    ["the-hungry-moon", foodCnt.count ?? 0],
  ]);

  const subsidiaryStatus: Record<string, OlapSubsidiarySyncEntry> = {};

  async function syncOne(
    slug: keyof typeof SUBSIDIARY_META,
    liveRes: { ok: true; rows: OlapStagingRow[] } | { ok: false; error: string }
  ) {
    const meta = SUBSIDIARY_META[slug];
    if (liveRes.ok) {
      const { data: insertedCount, error } = await supabase.rpc("replace_staging_org_sales", {
        p_org_slug: slug,
        p_rows: liveRes.rows,
      });
      if (error) {
        subsidiaryStatus[slug] = {
          status: (stagedCountByOrg.get(slug) ?? 0) > 0 ? "cached_retained" : "offline",
          rows: stagedCountByOrg.get(slug) ?? 0,
          error: error.message,
        };
      } else {
        subsidiaryStatus[slug] = { status: "synced", rows: Number(insertedCount ?? liveRes.rows.length) };
      }
      return;
    }

    // Live subsidiary timed out or errored: retain previously staged rows if present.
    const existingRows = stagedCountByOrg.get(slug) ?? 0;
    if (existingRows > 0) {
      subsidiaryStatus[slug] = {
        status: "cached_retained",
        rows: existingRows,
        error: liveRes.error,
      };
      return;
    }

    // Cold fallback: seed monthly rollup from subsidiary_snapshots if available.
    const snap = dbSnapshots.get(slug)?.snapshot;
    if (snap && snap.monthlyRevenue.length > 0) {
      const fallbackRows = normalizeSnapshotFallbackForOlap(
        slug,
        meta.name,
        meta.sector,
        meta.accent,
        snap
      );
      const { data: count, error } = await supabase.rpc("replace_staging_org_sales", {
        p_org_slug: slug,
        p_rows: fallbackRows,
      });
      if (!error) {
        subsidiaryStatus[slug] = {
          status: "snapshot_fallback",
          rows: Number(count ?? fallbackRows.length),
          error: liveRes.error,
        };
        return;
      }
    }

    subsidiaryStatus[slug] = { status: "offline", rows: 0, error: liveRes.error };
  }

  await Promise.all([
    syncOne(
      "toyota-dealership",
      toyotaRaw.ok ? { ok: true, rows: normalizeToyotaForOlap(toyotaRaw.data) } : toyotaRaw
    ),
    syncOne(
      "hardware-services",
      hardwareRaw.ok ? { ok: true, rows: normalizeHardwareForOlap(hardwareRaw.data) } : hardwareRaw
    ),
    syncOne(
      "the-hungry-moon",
      foodRaw.ok ? { ok: true, rows: normalizeFoodForOlap(foodRaw.data) } : foodRaw
    ),
    toyotaRaw.ok
      ? syncOrgProducts(supabase, "toyota-dealership", computeToyotaSnapshot(toyotaRaw.data, "").products)
      : Promise.resolve(true),
    hardwareRaw.ok
      ? syncOrgProducts(supabase, "hardware-services", computeHardwareSnapshot(hardwareRaw.data, "").products)
      : Promise.resolve(true),
    foodRaw.ok
      ? syncOrgProducts(supabase, "the-hungry-moon", computeFoodSnapshot(foodRaw.data, "").products)
      : Promise.resolve(true),
  ]);

  const durationMs = Math.max(1, Date.now() - startedAt);
  const { data: refreshSummary, error: refreshErr } = await supabase.rpc("refresh_sales_cube", {
    p_subsidiary_status: subsidiaryStatus,
    p_duration_ms: durationMs,
  });

  if (refreshErr) {
    return {
      ok: false,
      subsidiary_status: subsidiaryStatus,
      duration_ms: durationMs,
      error: refreshErr.message,
    };
  }

  const summary = refreshSummary as { refreshed_at?: string; fact_rows?: number } | null;
  return {
    ok: true,
    refreshed_at: summary?.refreshed_at ?? new Date().toISOString(),
    fact_rows: Number(summary?.fact_rows ?? 0),
    subsidiary_status: subsidiaryStatus,
    duration_ms: durationMs,
  };
}

export async function executeOlapQuery(
  supabase: SupabaseClient,
  config: Partial<OlapQueryConfig>,
  includeFacets = false
): Promise<{ ok: true; data: OlapQueryResult } | { ok: false; error: string }> {
  const { data, error } = await supabase.rpc("olap_query", {
    measures: config.measures?.length
      ? config.measures
      : ["completed_revenue_php", "order_count", "quantity", "avg_order_value_php"],
    row_dims: config.row_dims ?? ["org_name"],
    col_dims: config.col_dims ?? [],
    filters: config.filters ?? {},
    level: { mode: config.mode ?? "rollup", include_facets: includeFacets },
    top_n: config.top_n ?? null,
    compare: config.compare || null,
  });

  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true, data: data as OlapQueryResult };
}

export async function loadOlapMetadata(supabase: SupabaseClient): Promise<{
  lastRun: OlapRefreshRun | null;
  savedViews: OlapSavedView[];
}> {
  const [{ data: runRows }, { data: viewRows }] = await Promise.all([
    supabase
      .from("sa_etl_refresh_runs")
      .select("id, refreshed_at, fact_rows, subsidiary_status, duration_ms")
      .order("refreshed_at", { ascending: false })
      .limit(1),
    supabase
      .from("sa_olap_saved_views")
      .select("id, name, config, created_at, updated_at")
      .order("updated_at", { ascending: false })
      .limit(20),
  ]);

  return {
    lastRun: ((runRows ?? [])[0] as OlapRefreshRun | undefined) ?? null,
    savedViews: (viewRows ?? []) as OlapSavedView[],
  };
}
