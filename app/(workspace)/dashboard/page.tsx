import { Suspense } from "react";
import { redirect } from "next/navigation";
import { DashboardLiveClient } from "@/components/DashboardLiveClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import { fetchToyotaSnapshot } from "@/lib/toyota";
import type { ActivityLog, Product } from "@/lib/types";

async function DashboardContent() {
  const { supabase, profile, organizations } = await requireWorkspaceContext();

  if (profile.role !== "super_admin") {
    const ownOrg = organizations.find((o) => o.id === profile.organization_id);
    redirect(ownOrg ? `/orgs/${ownOrg.slug}` : "/login");
  }

  const toyotaOrgId = organizations.find((o) => o.slug === "toyota-dealership")?.id;

  const [{ data: logsData }, { data: productsData }, initialToyotaLive] = await Promise.all([
    supabase
      .from("activity_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("products")
      .select("id, organization_id, name, category, unit_price_label, availability, updated_label, created_at")
      .order("created_at", { ascending: true })
      .limit(200),
    fetchToyotaSnapshot(toyotaOrgId),
  ]);

  const adminFirstName = profile.full_name.trim().split(/\s+/)[0] || "Admin";

  return (
    <DashboardLiveClient
      adminFirstName={adminFirstName}
      toyotaOrgId={toyotaOrgId ?? null}
      organizations={organizations}
      localProducts={(productsData ?? []) as Product[]}
      activityLogs={(logsData ?? []) as ActivityLog[]}
      initialToyotaLive={initialToyotaLive}
    />
  );
}

export default function SuperAdminDashboardPage() {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}
