import { Suspense } from "react";
import { redirect } from "next/navigation";
import { DashboardLiveClient } from "@/components/DashboardLiveClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { fetchFoodSnapshot, getAnyCachedFoodSnapshot } from "@/lib/food";
import { fetchHardwareSnapshot, getAnyCachedHardwareSnapshot } from "@/lib/hardware";
import { loadDbSnapshots, resolveFastSnapshot, saveDbSnapshot } from "@/lib/snapshot-cache";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import { fetchToyotaSnapshot, getAnyCachedToyotaSnapshot } from "@/lib/toyota";
import type { ActivityLog, Product } from "@/lib/types";

async function DashboardContent() {
  const { supabase, profile, isSuperAdmin, organizations } = await requireWorkspaceContext();

  if (!isSuperAdmin) {
    const ownOrg = organizations.find((o) => o.id === profile.organization_id);
    redirect(ownOrg ? `/orgs/${ownOrg.slug}` : "/login");
  }

  const toyotaOrgId = organizations.find((o) => o.slug === "toyota-dealership")?.id;
  const hardwareOrgId = organizations.find((o) => o.slug === "hardware-services")?.id;
  const foodOrgId = organizations.find((o) => o.slug === "the-hungry-moon")?.id;

  const [{ data: logsData }, { data: productsData }, dbCache] = await Promise.all([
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
    loadDbSnapshots(supabase),
  ]);

  const [initialToyotaLive, initialHardwareLive, initialFoodLive] = await Promise.all([
    resolveFastSnapshot({
      slug: "toyota-dealership",
      orgId: toyotaOrgId,
      dbCache,
      getMemoryCached: getAnyCachedToyotaSnapshot,
      fetchFresh: fetchToyotaSnapshot,
      onFresh: (res) => void saveDbSnapshot(supabase, "toyota-dealership", res),
    }),
    resolveFastSnapshot({
      slug: "hardware-services",
      orgId: hardwareOrgId,
      dbCache,
      getMemoryCached: getAnyCachedHardwareSnapshot,
      fetchFresh: fetchHardwareSnapshot,
      onFresh: (res) => void saveDbSnapshot(supabase, "hardware-services", res),
    }),
    resolveFastSnapshot({
      slug: "the-hungry-moon",
      orgId: foodOrgId,
      dbCache,
      getMemoryCached: getAnyCachedFoodSnapshot,
      fetchFresh: fetchFoodSnapshot,
      onFresh: (res) => void saveDbSnapshot(supabase, "the-hungry-moon", res),
    }),
  ]);

  const adminFirstName = profile.full_name.trim().split(/\s+/)[0] || "Admin";

  return (
    <DashboardLiveClient
      adminFirstName={adminFirstName}
      toyotaOrgId={toyotaOrgId ?? null}
      hardwareOrgId={hardwareOrgId ?? null}
      foodOrgId={foodOrgId ?? null}
      organizations={organizations}
      localProducts={(productsData ?? []) as Product[]}
      activityLogs={(logsData ?? []) as ActivityLog[]}
      initialToyotaLive={initialToyotaLive}
      initialHardwareLive={initialHardwareLive}
      initialFoodLive={initialFoodLive}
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
