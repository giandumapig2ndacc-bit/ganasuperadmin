import { Suspense } from "react";
import { OrganizationsClient } from "@/components/OrganizationsClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { getAnyCachedFoodSnapshot, pingFoodConnection } from "@/lib/food";
import { getAnyCachedHardwareSnapshot, pingHardwareConnection } from "@/lib/hardware";
import { loadDbSnapshots } from "@/lib/snapshot-cache";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import { getAnyCachedToyotaSnapshot, pingToyotaConnection } from "@/lib/toyota";
import type { ToyotaLiveResult } from "@/lib/toyota-metrics";

function pickCached(
  mem: ToyotaLiveResult | null,
  db: ToyotaLiveResult | undefined
): ToyotaLiveResult | null {
  if (mem?.connected) return mem;
  if (db) return db;
  return mem;
}

async function OrganizationsContent() {
  const { supabase, organizations } = await requireWorkspaceContext();

  const dbCache = await loadDbSnapshots(supabase);
  const cachedToyota = pickCached(getAnyCachedToyotaSnapshot(), dbCache.get("toyota-dealership"));
  const cachedHardware = pickCached(getAnyCachedHardwareSnapshot(), dbCache.get("hardware-services"));
  const cachedFood = pickCached(getAnyCachedFoodSnapshot(), dbCache.get("the-hungry-moon"));

  const [toyotaLive, hardwareLive, foodLive] = await Promise.all([
    cachedToyota ? Promise.resolve(cachedToyota) : pingToyotaConnection(),
    cachedHardware ? Promise.resolve(cachedHardware) : pingHardwareConnection(),
    cachedFood ? Promise.resolve(cachedFood) : pingFoodConnection(),
  ]);

  return (
    <OrganizationsClient
      organizations={organizations}
      initialToyotaLive={toyotaLive}
      initialHardwareLive={hardwareLive}
      initialFoodLive={foodLive}
    />
  );
}

export default function OrganizationsPage() {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <OrganizationsContent />
    </Suspense>
  );
}
