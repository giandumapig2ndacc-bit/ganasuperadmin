import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ProductsCatalogClient } from "@/components/ProductsCatalogClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { fetchFoodSnapshot, getAnyCachedFoodSnapshot } from "@/lib/food";
import { fetchHardwareSnapshot, getAnyCachedHardwareSnapshot } from "@/lib/hardware";
import { loadDbSnapshots, resolveFastSnapshot, saveDbSnapshot } from "@/lib/snapshot-cache";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import { fetchToyotaSnapshot, getAnyCachedToyotaSnapshot } from "@/lib/toyota";
import type { Product } from "@/lib/types";

async function ProductsContent() {
  const { supabase, profile, isSuperAdmin, organizations } = await requireWorkspaceContext();

  if (!isSuperAdmin) {
    const ownOrg = organizations.find((o) => o.id === profile.organization_id);
    redirect(ownOrg ? `/orgs/${ownOrg.slug}` : "/login");
  }

  const toyotaOrgId = organizations.find((o) => o.slug === "toyota-dealership")?.id;
  const hardwareOrgId = organizations.find((o) => o.slug === "hardware-services")?.id;
  const foodOrgId = organizations.find((o) => o.slug === "the-hungry-moon")?.id;

  // shortcut: capped at 200 rows for client filtering; move search/filter to SQL query params when a catalog exceeds 200 items
  const [{ data: productsData }, dbCache] = await Promise.all([
    supabase
      .from("products")
      .select("*, organizations(name, slug)")
      .order("created_at", { ascending: true })
      .limit(200),
    loadDbSnapshots(supabase),
  ]);

  const [toyotaLive, hardwareLive, foodLive] = await Promise.all([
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

  return (
    <ProductsCatalogClient
      products={(productsData ?? []) as Product[]}
      organizations={organizations}
      initialToyotaLive={toyotaLive}
      initialHardwareLive={hardwareLive}
      initialFoodLive={foodLive}
    />
  );
}

export default function ConsolidatedProductsPage() {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <ProductsContent />
    </Suspense>
  );
}
