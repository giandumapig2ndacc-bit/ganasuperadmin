import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { OrgWorkspaceClient } from "@/components/OrgWorkspaceClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { fetchFoodSnapshot, getAnyCachedFoodSnapshot } from "@/lib/food";
import { fetchHardwareSnapshot, getAnyCachedHardwareSnapshot } from "@/lib/hardware";
import { loadDbSnapshots, resolveFastSnapshot, saveDbSnapshot } from "@/lib/snapshot-cache";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import { fetchToyotaSnapshot, getAnyCachedToyotaSnapshot } from "@/lib/toyota";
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
  const [{ data: recordsData }, { data: stagesData }, dbCache] = await Promise.all([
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
    isLiveFeed ? loadDbSnapshots(supabase) : Promise.resolve(new Map()),
  ]);

  const initialLiveFeed = isToyota
    ? await resolveFastSnapshot({
        slug: "toyota-dealership",
        orgId: organization.id,
        dbCache,
        getMemoryCached: getAnyCachedToyotaSnapshot,
        fetchFresh: fetchToyotaSnapshot,
        onFresh: (res) => void saveDbSnapshot(supabase, "toyota-dealership", res),
      })
    : isHardware
    ? await resolveFastSnapshot({
        slug: "hardware-services",
        orgId: organization.id,
        dbCache,
        getMemoryCached: getAnyCachedHardwareSnapshot,
        fetchFresh: fetchHardwareSnapshot,
        onFresh: (res) => void saveDbSnapshot(supabase, "hardware-services", res),
      })
    : isFood
    ? await resolveFastSnapshot({
        slug: "the-hungry-moon",
        orgId: organization.id,
        dbCache,
        getMemoryCached: getAnyCachedFoodSnapshot,
        fetchFresh: fetchFoodSnapshot,
        onFresh: (res) => void saveDbSnapshot(supabase, "the-hungry-moon", res),
      })
    : null;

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
