import { Suspense } from "react";
import { ProductsCatalogClient } from "@/components/ProductsCatalogClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import { requireWorkspaceContext } from "@/lib/supabase/server";
import type { Product } from "@/lib/types";

async function ProductsContent() {
  const { supabase, organizations } = await requireWorkspaceContext();

  // shortcut: capped at 1,000 rows for client filtering; move search/filter to SQL query params when total catalog exceeds 1,000 items
  const { data: productsData } = await supabase
    .from("products")
    .select(
      "id, organization_id, name, category, unit_price_label, availability, updated_label, created_at, source_key, is_live, sku_or_ref, unit_price_php, stock_quantity, synced_at, organizations(name, slug)"
    )
    .order("created_at", { ascending: false })
    .limit(1000);

  return (
    <ProductsCatalogClient
      products={(productsData ?? []) as unknown as Product[]}
      organizations={organizations}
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
