import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { OrgWorkspaceClient } from "@/components/OrgWorkspaceClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { fetchFoodSnapshot } from "@/lib/food";
import { fetchHardwareSnapshot } from "@/lib/hardware";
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
  const isHardware = organization.slug === "hardware-services";
  const isFood = organization.slug === "the-hungry-moon";
  const isLiveFeed = isToyota || isHardware || isFood;

  // shortcut: capped at 200 operational records; add pagination when an org exceeds 200 active records
  const [{ data: recordsData }, { data: stagesData }, initialLiveFeed] = await Promise.all([
    isLiveFeed
      ? Promise.resolve({ data: [] as OrgRecord[] })
      : supabase
          .from("org_records")
          .select("*")
          .eq("organization_id", organization.id)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: false })
          .limit(200),
    isLiveFeed
      ? Promise.resolve({ data: [] as PipelineStage[] })
      : supabase
          .from("pipeline_stages")
          .select("*")
          .eq("organization_id", organization.id)
          .order("sort_order", { ascending: true }),
    isToyota
      ? fetchToyotaSnapshot(organization.id)
      : isHardware
      ? fetchHardwareSnapshot(organization.id)
      : isFood
      ? fetchFoodSnapshot(organization.id)
      : Promise.resolve(null),
  ]);

  return (
    <OrgWorkspaceClient
      organization={organization}
      records={(recordsData ?? []) as OrgRecord[]}
      stages={(stagesData ?? []) as PipelineStage[]}
      isSuperAdmin={isSuperAdmin}
      initialLiveFeed={initialLiveFeed}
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
