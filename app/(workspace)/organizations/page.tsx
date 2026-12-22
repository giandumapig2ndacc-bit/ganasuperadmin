import { Suspense } from "react";
import { OrganizationsClient } from "@/components/OrganizationsClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { getAnyCachedFoodSnapshot, pingFoodConnection } from "@/lib/food";
import { getAnyCachedHardwareSnapshot, pingHardwareConnection } from "@/lib/hardware";
import { loadDbSnapshots } from "@/lib/snapshot-cache";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import { getAnyCachedToyotaSnapshot, pingToyotaConnection } from "@/lib/toyota";
import type { ToyotaLiveResult } from "@/lib/toyota-metrics";

async function resolveLiveStatus(
  mem: ToyotaLiveResult | null,
  db: ToyotaLiveResult | undefined,
  ping: () => Promise<ToyotaLiveResult>
): Promise<ToyotaLiveResult> {
  if (mem?.connected && !mem.stale) return mem;
  const freshPing = await ping();
  if (freshPing.connected) return freshPing;
  if (db) return db;
  return freshPing;
}

async function OrganizationsContent() {
  const { supabase, organizations } = await requireWorkspaceContext();

  const dbCache = await loadDbSnapshots(supabase);

  const [toyotaLive, hardwareLive, foodLive] = await Promise.all([
    resolveLiveStatus(
      getAnyCachedToyotaSnapshot(60_000),
      dbCache.get("toyota-dealership"),
      pingToyotaConnection
    ),
    resolveLiveStatus(
      getAnyCachedHardwareSnapshot(60_000),
      dbCache.get("hardware-services"),
      pingHardwareConnection
    ),
    resolveLiveStatus(
      getAnyCachedFoodSnapshot(60_000),
      dbCache.get("the-hungry-moon"),
      pingFoodConnection
    ),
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
