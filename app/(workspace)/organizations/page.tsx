import { redirect } from "next/navigation";
import { OrganizationsClient } from "@/components/OrganizationsClient";
import { requireWorkspaceContext } from "@/lib/supabase/server";

export default async function OrganizationsPage() {
  const { profile, organizations } = await requireWorkspaceContext();

  if (profile.role !== "super_admin") {
    const ownOrg = organizations.find((o) => o.id === profile.organization_id);
    redirect(ownOrg ? `/orgs/${ownOrg.slug}` : "/login");
  }

  return <OrganizationsClient organizations={organizations} />;
}
