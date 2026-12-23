import type { SupabaseClient } from "@supabase/supabase-js";
import type { ToyotaLiveResult, ToyotaLiveSnapshot } from "@/lib/toyota-metrics";
import type { Product } from "@/lib/types";

interface SnapshotCacheRow {
  slug: string;
  admin_url: string;
  snapshot: ToyotaLiveSnapshot;
  fetched_at: string;
}

const lastSavedKeyBySlug = new Map<string, string>();

export async function syncOrgProducts(
  supabase: SupabaseClient,
  slug: string,
  products: Product[]
): Promise<boolean> {
  if (!products || products.length === 0) return true;
  const payload = products.map((p) => {
    const parsedTs = Date.parse(p.created_at);
    return {
      source_key: p.source_key ?? p.id,
      name: p.name,
      category: p.category,
      unit_price_label: p.unit_price_label,
      availability: p.availability,
      updated_label: p.updated_label,
      sku_or_ref: p.sku_or_ref ?? null,
      unit_price_php: p.unit_price_php ?? null,
      stock_quantity: p.stock_quantity ?? null,
      created_at: Number.isFinite(parsedTs) ? new Date(parsedTs).toISOString() : new Date().toISOString(),
    };
  });
  try {
    const { error } = await supabase.rpc("sync_org_products", {
      p_org_slug: slug,
      p_products: payload,
    });
    return !error;
  } catch {
    return false;
  }
}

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
    const [snapRes, productsSynced] = await Promise.all([
      supabase.from("subsidiary_snapshots").upsert(
        {
          slug,
          admin_url: result.adminUrl,
          snapshot: result.snapshot,
          fetched_at: result.fetchedAt,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "slug" }
      ),
      syncOrgProducts(supabase, slug, result.snapshot.products ?? []),
    ]);
    if ((snapRes.error || !productsSynced) && lastSavedKeyBySlug.get(slug) === result.fetchedAt) {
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
