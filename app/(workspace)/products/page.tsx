import { Suspense } from "react";
import { ProductsCatalogClient } from "@/components/ProductsCatalogClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { loadAllLiveSnapshots } from "@/lib/live-loaders";
import { loadDbSnapshots } from "@/lib/snapshot-cache";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import type { Product } from "@/lib/types";

async function ProductsContent() {
  const { supabase, organizations } = await requireWorkspaceContext();

  // shortcut: capped at 200 rows for client filtering; move search/filter to SQL query params when a catalog exceeds 200 items
  const [{ data: productsData }, dbCache] = await Promise.all([
    supabase
      .from("products")
      .select("*, organizations(name, slug)")
      .order("created_at", { ascending: true })
      .limit(200),
    loadDbSnapshots(supabase),
  ]);

  const { toyotaLive, hardwareLive, foodLive } = await loadAllLiveSnapshots(
    supabase,
    organizations,
    dbCache
  );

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
