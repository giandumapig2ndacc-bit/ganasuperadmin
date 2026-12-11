import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { OrgWorkspaceClient } from "@/components/OrgWorkspaceClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import { fetchToyotaSnapshot } from "@/lib/toyota";
import type { OrgRecord, PipelineStage } from "@/lib/types";

async function OrgWorkspaceContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { supabase, profile, isSuperAdmin, organizations } = await requireWorkspaceContext();

  const organization = organizations.find((o) => o.slug === slug);
  if (!organization) {
    if (!isSuperAdmin) {
      const ownOrg = organizations.find((o) => o.id === profile.organization_id);
      if (ownOrg) redirect(`/orgs/${ownOrg.slug}`);
    }
    notFound();
  }

  if (!isSuperAdmin && profile.organization_id !== organization.id) {
    const ownOrg = organizations.find((o) => o.id === profile.organization_id);
    redirect(ownOrg ? `/orgs/${ownOrg.slug}` : "/login");
  }

  const isToyota = organization.slug === "toyota-dealership";

  // shortcut: capped at 200 operational records; add pagination when an org exceeds 200 active records
  const [{ data: recordsData }, { data: stagesData }, initialToyotaLive] = await Promise.all([
    isToyota
      ? Promise.resolve({ data: [] as OrgRecord[] })
      : supabase
          .from("org_records")
          .select("*")
          .eq("organization_id", organization.id)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: false })
          .limit(200),
    isToyota
      ? Promise.resolve({ data: [] as PipelineStage[] })
      : supabase
          .from("pipeline_stages")
          .select("*")
          .eq("organization_id", organization.id)
          .order("sort_order", { ascending: true }),
    isToyota ? fetchToyotaSnapshot(organization.id) : Promise.resolve(null),
  ]);

  return (
    <OrgWorkspaceClient
      organization={organization}
      records={(recordsData ?? []) as OrgRecord[]}
      stages={(stagesData ?? []) as PipelineStage[]}
      isSuperAdmin={isSuperAdmin}
      initialToyotaLive={initialToyotaLive}
    />
  );
}

export default function OrganizationWorkspacePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <OrgWorkspaceContent params={params} />
    </Suspense>
  );
}
