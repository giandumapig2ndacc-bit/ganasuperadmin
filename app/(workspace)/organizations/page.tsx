import { Suspense } from "react";
import { redirect } from "next/navigation";
import { OrganizationsClient } from "@/components/OrganizationsClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { requireWorkspaceContext } from "@/lib/supabase/server";

async function OrganizationsContent() {
  const { profile, organizations } = await requireWorkspaceContext();

  if (profile.role !== "super_admin") {
    const ownOrg = organizations.find((o) => o.id === profile.organization_id);
    redirect(ownOrg ? `/orgs/${ownOrg.slug}` : "/login");
  }

  return <OrganizationsClient organizations={organizations} />;
}

export default function OrganizationsPage() {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <OrganizationsContent />
    </Suspense>
  );
}
