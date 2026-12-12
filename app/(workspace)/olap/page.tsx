import { Suspense } from "react";
import { OlapExplorerClient } from "@/components/olap/OlapExplorerClient";
import { WorkspaceSkeleton } from "@/components/WorkspaceSkeleton";
import type { OlapQueryConfig } from "@/lib/olap-etl";
import { executeOlapQuery, loadOlapMetadata } from "@/lib/olap-server";
import { requireWorkspaceContext } from "@/lib/supabase/server";

const DEFAULT_OLAP_CONFIG: OlapQueryConfig = {
  measures: ["completed_revenue_php", "order_count", "quantity", "avg_order_value_php"],
  row_dims: ["org_name", "category"],
  col_dims: [],
  filters: {},
  mode: "rollup",
  top_n: null,
  compare: "",
  chartType: "bar",
  heatmap: true,
};

async function OlapContent() {
  const { supabase } = await requireWorkspaceContext();

  const [queryRes, meta] = await Promise.all([
    executeOlapQuery(supabase, DEFAULT_OLAP_CONFIG, true),
    loadOlapMetadata(supabase),
  ]);

  return (
    <OlapExplorerClient
      initialConfig={DEFAULT_OLAP_CONFIG}
      initialResult={queryRes.ok ? queryRes.data : null}
      initialLastRun={meta.lastRun}
      initialSavedViews={meta.savedViews}
    />
  );
}

export default function OlapPage() {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <OlapContent />
    </Suspense>
  );
}
