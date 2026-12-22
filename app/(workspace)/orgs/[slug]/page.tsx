import { Suspense } from "react";
import { notFound } from "next/navigation";
import { OrgWorkspaceClient } from "@/components/OrgWorkspaceClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { isLiveSubsidiarySlug, loadLiveSnapshotForSlug } from "@/lib/live-loaders";
import { loadDbSnapshots } from "@/lib/snapshot-cache";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import type { OrgRecord, PipelineStage } from "@/lib/types";

async function OrgWorkspaceContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { supabase, isSuperAdmin, organizations } = await requireWorkspaceContext();

  const organization = organizations.find((o) => o.slug === slug);
  if (!organization) {
    notFound();
  }

  const isLiveFeed = isLiveSubsidiarySlug(organization.slug);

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
    isLiveFeed ? loadDbSnapshots(supabase, organization.slug) : Promise.resolve(new Map()),
  ]);

  const initialLiveFeed = isLiveSubsidiarySlug(organization.slug)
    ? await loadLiveSnapshotForSlug(supabase, organization.slug, organization.id, dbCache)
    : null;

  return (
    <OrgWorkspaceClient
      key={organization.id}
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
