import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ProductsCatalogClient } from "@/components/ProductsCatalogClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { getRecentOrFreshFoodSnapshot } from "@/lib/food";
import { getRecentOrFreshHardwareSnapshot } from "@/lib/hardware";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import { getRecentOrFreshToyotaSnapshot } from "@/lib/toyota";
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
  const [{ data: productsData }, toyotaLive, hardwareLive, foodLive] = await Promise.all([
    supabase
      .from("products")
      .select("*, organizations(name, slug)")
      .order("created_at", { ascending: true })
      .limit(200),
    getRecentOrFreshToyotaSnapshot(toyotaOrgId, 30_000),
    getRecentOrFreshHardwareSnapshot(hardwareOrgId, 30_000),
    getRecentOrFreshFoodSnapshot(foodOrgId, 30_000),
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
