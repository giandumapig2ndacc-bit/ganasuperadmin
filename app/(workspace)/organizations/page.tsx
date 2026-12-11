import { Suspense } from "react";
import { redirect } from "next/navigation";
import { OrganizationsClient } from "@/components/OrganizationsClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import { fetchToyotaSnapshot } from "@/lib/toyota";

async function OrganizationsContent() {
  const { profile, organizations } = await requireWorkspaceContext();

  if (profile.role !== "super_admin") {
    const ownOrg = organizations.find((o) => o.id === profile.organization_id);
    redirect(ownOrg ? `/orgs/${ownOrg.slug}` : "/login");
  }

  const toyotaOrgId = organizations.find((o) => o.slug === "toyota-dealership")?.id;
  const toyotaLive = await fetchToyotaSnapshot(toyotaOrgId);

  return (
    <OrganizationsClient
      organizations={organizations}
      toyotaLiveConnected={toyotaLive.connected}
      toyotaAdminUrl={toyotaLive.adminUrl}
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
