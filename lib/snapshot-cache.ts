import type { SupabaseClient } from "@supabase/supabase-js";
import type { ToyotaLiveResult, ToyotaLiveSnapshot } from "@/lib/toyota-metrics";

interface SnapshotCacheRow {
  slug: string;
  admin_url: string;
  snapshot: ToyotaLiveSnapshot;
  fetched_at: string;
}

const lastSavedKeyBySlug = new Map<string, string>();

export async function loadDbSnapshots(
  supabase: SupabaseClient,
  slug?: string
): Promise<Map<string, ToyotaLiveResult>> {
  const map = new Map<string, ToyotaLiveResult>();
  try {
    const query = supabase
      .from("subsidiary_snapshots")
      .select("slug, admin_url, snapshot, fetched_at");
    const { data, error } = slug ? await query.eq("slug", slug) : await query;
    if (error || !data) return map;

    for (const row of data as SnapshotCacheRow[]) {
      if (!row.slug || !row.snapshot) continue;
      map.set(row.slug, {
        connected: true,
        stale: true,
        fetchedAt: row.fetched_at,
        adminUrl: row.admin_url,
        snapshot: row.snapshot,
      });
    }
  } catch {
    // Cache read failures fall back cleanly to live external queries.
  }
  return map;
}

export async function saveDbSnapshot(
  supabase: SupabaseClient,
  slug: string,
  result: ToyotaLiveResult
): Promise<void> {
  if (!result.connected || !result.snapshot) return;
  // Deduplicate identical writes across concurrent SSE tabs sharing one broadcast.
  if (lastSavedKeyBySlug.get(slug) === result.fetchedAt) return;
  lastSavedKeyBySlug.set(slug, result.fetchedAt);
  try {
    const { error } = await supabase.from("subsidiary_snapshots").upsert(
      {
        slug,
        admin_url: result.adminUrl,
        snapshot: result.snapshot,
        fetched_at: result.fetchedAt,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "slug" }
    );
    if (error && lastSavedKeyBySlug.get(slug) === result.fetchedAt) {
      lastSavedKeyBySlug.delete(slug);
    }
  } catch {
    if (lastSavedKeyBySlug.get(slug) === result.fetchedAt) {
      lastSavedKeyBySlug.delete(slug);
    }
  }
}

export async function resolveFastSnapshot(opts: {
  slug: string;
  orgId?: string;
  dbCache: Map<string, ToyotaLiveResult>;
  getMemoryCached: (maxFreshMs?: number) => ToyotaLiveResult | null;
  fetchFresh: (orgId?: string) => Promise<ToyotaLiveResult>;
  onFresh?: (result: ToyotaLiveResult) => void;
  maxFreshMs?: number;
}): Promise<ToyotaLiveResult> {
  const mem = opts.getMemoryCached(opts.maxFreshMs ?? 15_000);
  if (mem?.connected) return mem;

  const dbHit = opts.dbCache.get(opts.slug);
  if (dbHit) return dbHit;

  if (mem) return mem;

  // First-ever cold boot with an empty cache: fetch live (bounded by 5s timeout) and persist.
  const fresh = await opts.fetchFresh(opts.orgId);
  if (fresh.connected && fresh.snapshot) {
    opts.onFresh?.(fresh);
  }
  return fresh;
}
