import { Suspense } from "react";
import { DashboardLiveClient } from "@/components/DashboardLiveClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { loadAllLiveSnapshots } from "@/lib/live-loaders";
import { loadDbSnapshots } from "@/lib/snapshot-cache";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import type { ActivityLog, Product } from "@/lib/types";

async function DashboardContent() {
  const { supabase, profile, organizations } = await requireWorkspaceContext();

  const [{ data: logsData }, { data: productsData }, dbCache] = await Promise.all([
    supabase
      .from("activity_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("products")
      .select("id, organization_id, name, category, unit_price_label, availability, updated_label, created_at")
      .eq("is_live", false)
      .order("created_at", { ascending: true })
      .limit(200),
    loadDbSnapshots(supabase),
  ]);

  const { toyotaOrgId, hardwareOrgId, foodOrgId, toyotaLive, hardwareLive, foodLive } =
    await loadAllLiveSnapshots(supabase, organizations, dbCache);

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
      initialToyotaLive={toyotaLive}
      initialHardwareLive={hardwareLive}
      initialFoodLive={foodLive}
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
