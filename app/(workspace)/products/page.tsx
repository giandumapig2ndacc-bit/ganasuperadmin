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

  const { data: productsData } = await supabase
    .from("products")
    .select("*, organizations(name, slug)")
    .order("created_at", { ascending: true });

  return (
    <ProductsCatalogClient
      products={(productsData ?? []) as Product[]}
      organizations={organizations}
    />
  );
}
