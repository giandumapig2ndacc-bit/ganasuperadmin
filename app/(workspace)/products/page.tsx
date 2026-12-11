import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ProductsCatalogClient } from "@/components/ProductsCatalogClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import { fetchToyotaSnapshot } from "@/lib/toyota";
import type { Product } from "@/lib/types";

async function ProductsContent() {
  const { supabase, profile, organizations } = await requireWorkspaceContext();

  if (profile.role !== "super_admin") {
    const ownOrg = organizations.find((o) => o.id === profile.organization_id);
    redirect(ownOrg ? `/orgs/${ownOrg.slug}` : "/login");
  }

  const toyotaOrgId = organizations.find((o) => o.slug === "toyota-dealership")?.id;

  // shortcut: capped at 200 rows for client filtering; move search/filter to SQL query params when a catalog exceeds 200 items
  const [{ data: productsData }, toyotaLive] = await Promise.all([
    supabase
      .from("products")
      .select("*, organizations(name, slug)")
      .order("created_at", { ascending: true })
      .limit(200),
    fetchToyotaSnapshot(toyotaOrgId),
  ]);

  const dbProducts = (productsData ?? []) as Product[];
  const mergedProducts =
    toyotaLive.connected && toyotaLive.snapshot
      ? [
          ...dbProducts.filter((p) => p.organizations?.slug !== "toyota-dealership"),
          ...toyotaLive.snapshot.products,
        ]
      : dbProducts;

  return <ProductsCatalogClient products={mergedProducts} organizations={organizations} />;
}

export default function ConsolidatedProductsPage() {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <ProductsContent />
    </Suspense>
  );
}
