import { Suspense } from "react";
import { redirect } from "next/navigation";
import { OrganizationsClient } from "@/components/OrganizationsClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { getAnyCachedFoodSnapshot, pingFoodConnection } from "@/lib/food";
import { getAnyCachedHardwareSnapshot, pingHardwareConnection } from "@/lib/hardware";
import { loadDbSnapshots } from "@/lib/snapshot-cache";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import { getAnyCachedToyotaSnapshot, pingToyotaConnection } from "@/lib/toyota";

async function OrganizationsContent() {
  const { supabase, profile, isSuperAdmin, organizations } = await requireWorkspaceContext();

  if (!isSuperAdmin) {
    const ownOrg = organizations.find((o) => o.id === profile.organization_id);
    redirect(ownOrg ? `/orgs/${ownOrg.slug}` : "/login");
  }

  const dbCache = await loadDbSnapshots(supabase);
  const cachedToyota = getAnyCachedToyotaSnapshot() ?? dbCache.get("toyota-dealership");
  const cachedHardware = getAnyCachedHardwareSnapshot() ?? dbCache.get("hardware-services");
  const cachedFood = getAnyCachedFoodSnapshot() ?? dbCache.get("the-hungry-moon");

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
