import { Suspense } from "react";
import { redirect } from "next/navigation";
import { OrganizationsClient } from "@/components/OrganizationsClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import { pingToyotaConnection } from "@/lib/toyota";

async function OrganizationsContent() {
  const { profile, isSuperAdmin, organizations } = await requireWorkspaceContext();

  if (!isSuperAdmin) {
    const ownOrg = organizations.find((o) => o.id === profile.organization_id);
    redirect(ownOrg ? `/orgs/${ownOrg.slug}` : "/login");
  }

  const toyotaLive = await pingToyotaConnection();

  return (
    <OrganizationsClient
      organizations={organizations}
      initialToyotaLive={toyotaLive}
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
