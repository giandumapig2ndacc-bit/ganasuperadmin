import { redirect } from "next/navigation";
import { ProductsCatalogClient } from "@/components/ProductsCatalogClient";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import type { Product } from "@/lib/types";

export default async function ConsolidatedProductsPage() {
  const { supabase, profile, organizations } = await requireWorkspaceContext();

  if (profile.role !== "super_admin") {
    const ownOrg = organizations.find((o) => o.id === profile.organization_id);
    redirect(ownOrg ? `/orgs/${ownOrg.slug}` : "/login");
  }

  // shortcut: capped at 200 rows for client filtering; move search/filter to SQL query params when a catalog exceeds 200 items
  const { data: productsData } = await supabase
    .from("products")
    .select("*, organizations(name, slug)")
    .order("created_at", { ascending: true })
    .limit(200);

  return (
    <ProductsCatalogClient
      products={(productsData ?? []) as Product[]}
      organizations={organizations}
    />
  );
}
