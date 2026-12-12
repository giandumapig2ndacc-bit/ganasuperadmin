import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { fetchFoodSnapshot, getAnyCachedFoodSnapshot } from "@/lib/food";
import { fetchHardwareSnapshot, getAnyCachedHardwareSnapshot } from "@/lib/hardware";
import { resolveFastSnapshot, saveDbSnapshot } from "@/lib/snapshot-cache";
import { fetchToyotaSnapshot, getAnyCachedToyotaSnapshot } from "@/lib/toyota";
import type { ToyotaLiveResult } from "@/lib/toyota-metrics";
import type { Organization } from "@/lib/types";

const LIVE_RESOLVERS = {
  "toyota-dealership": {
    getMemoryCached: getAnyCachedToyotaSnapshot,
    fetchFresh: fetchToyotaSnapshot,
  },
  "hardware-services": {
    getMemoryCached: getAnyCachedHardwareSnapshot,
    fetchFresh: fetchHardwareSnapshot,
  },
  "the-hungry-moon": {
    getMemoryCached: getAnyCachedFoodSnapshot,
    fetchFresh: fetchFoodSnapshot,
  },
} as const;

export type LiveSubsidiarySlug = keyof typeof LIVE_RESOLVERS;

export function isLiveSubsidiarySlug(slug: string): slug is LiveSubsidiarySlug {
  return slug in LIVE_RESOLVERS;
}

export function loadLiveSnapshotForSlug(
  supabase: SupabaseClient,
  slug: LiveSubsidiarySlug,
  orgId: string | undefined,
  dbCache: Map<string, ToyotaLiveResult>
): Promise<ToyotaLiveResult> {
  const { getMemoryCached, fetchFresh } = LIVE_RESOLVERS[slug];
  return resolveFastSnapshot({
    slug,
    orgId,
    dbCache,
    getMemoryCached,
    fetchFresh,
    onFresh: (res) => after(() => saveDbSnapshot(supabase, slug, res)),
  });
}

export async function loadAllLiveSnapshots(
  supabase: SupabaseClient,
  organizations: Organization[],
  dbCache: Map<string, ToyotaLiveResult>
) {
  const orgIdOf = (slug: LiveSubsidiarySlug) => organizations.find((o) => o.slug === slug)?.id;
  const toyotaOrgId = orgIdOf("toyota-dealership");
  const hardwareOrgId = orgIdOf("hardware-services");
  const foodOrgId = orgIdOf("the-hungry-moon");

  const [toyotaLive, hardwareLive, foodLive] = await Promise.all([
    loadLiveSnapshotForSlug(supabase, "toyota-dealership", toyotaOrgId, dbCache),
    loadLiveSnapshotForSlug(supabase, "hardware-services", hardwareOrgId, dbCache),
    loadLiveSnapshotForSlug(supabase, "the-hungry-moon", foodOrgId, dbCache),
  ]);

  return { toyotaOrgId, hardwareOrgId, foodOrgId, toyotaLive, hardwareLive, foodLive };
}
