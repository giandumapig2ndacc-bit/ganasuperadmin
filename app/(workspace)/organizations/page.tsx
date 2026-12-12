import { Suspense } from "react";
import { redirect } from "next/navigation";
import { OrganizationsClient } from "@/components/OrganizationsClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { pingFoodConnection } from "@/lib/food";
import { pingHardwareConnection } from "@/lib/hardware";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import { pingToyotaConnection } from "@/lib/toyota";

async function OrganizationsContent() {
  const { profile, isSuperAdmin, organizations } = await requireWorkspaceContext();

  if (!isSuperAdmin) {
    const ownOrg = organizations.find((o) => o.id === profile.organization_id);
    redirect(ownOrg ? `/orgs/${ownOrg.slug}` : "/login");
  }

  const [toyotaLive, hardwareLive, foodLive] = await Promise.all([
    pingToyotaConnection(),
    pingHardwareConnection(),
    pingFoodConnection(),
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
