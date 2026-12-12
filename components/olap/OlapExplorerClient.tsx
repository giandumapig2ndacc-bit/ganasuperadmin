"use client";

import { useMemo, useState, useTransition } from "react";
import { deleteOlapViewAction, saveOlapViewAction } from "@/app/actions";
import { KpiCard } from "@/components/KpiCard";
import { OlapLinkedChart } from "@/components/olap/OlapLinkedChart";
import { useOlapQuery } from "@/components/olap/useOlapQuery";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
import { PillButton } from "@/components/ui/PillButton";
import { useToast } from "@/components/ui/ToastProvider";
import { formatRevenueCompact } from "@/lib/types";
import {
  aoaToCsv,
  aoaToExcelXml,
  buildPivotMatrix,
  formatOlapMeasure,
  OLAP_DIMENSIONS,
  OLAP_MEASURES,
  pivotMatrixToAoa,
  type OlapCompareMode,
  type OlapDimId,
  type OlapMeasureId,
  type OlapQueryConfig,
  type OlapQueryResult,
  type OlapRefreshRun,
  type OlapSavedView,
} from "@/lib/olap-etl";

interface DrillStep {
  dim: OlapDimId;
  value: string;
  prevRowDims: OlapDimId[];
}

interface OlapExplorerClientProps {
  initialConfig: OlapQueryConfig;
  initialResult: OlapQueryResult | null;
  initialLastRun: OlapRefreshRun | null;
  initialSavedViews: OlapSavedView[];
}

type WorkbenchTab = "axes" | "filters" | "views";

const PIVOT_COL_DIMS: OlapDimId[] = [
  "year",
  "quarter",
  "month",
  "sector",
  "org_name",
  "category",
  "customer_segment",
  "channel",
  "payment_method",
  "status_group",
];

const SLICE_FACETS: { dim: OlapDimId; label: string }[] = [
  { dim: "org_name", label: "Organization" },
  { dim: "sector", label: "Sector" },
  { dim: "status_group", label: "Status" },
  { dim: "category", label: "Category" },
  { dim: "channel", label: "Channel" },
  { dim: "payment_method", label: "Payment" },
  { dim: "year", label: "Year" },
];

const SUBSIDIARY_LABELS: Record<string, string> = {
  "toyota-dealership": "Toyota",
  "hardware-services": "Iron Stock",
  "the-hungry-moon": "Hungry Moon",
};

const QUICK_PRESETS: { label: string; config: OlapQueryConfig }[] = [
  {
    label: "Org × Category",
    config: {
      measures: ["completed_revenue_php", "order_count", "quantity", "avg_order_value_php"],
      row_dims: ["org_name", "category"],
      col_dims: [],
      filters: {},
      mode: "rollup",
      top_n: null,
      compare: "",
      chartType: "bar",
      heatmap: true,
    },
  },
  {
    label: "Org × Year Pivot",
    config: {
      measures: ["completed_revenue_php", "order_count"],
      row_dims: ["org_name"],
      col_dims: ["year"],
      filters: { status_group: ["Completed"] },
      mode: "rollup",
      top_n: null,
      compare: "",
      chartType: "stacked",
      heatmap: true,
    },
  },
  {
    label: "Monthly MoM Trend",
    config: {
      measures: ["completed_revenue_php", "order_count", "avg_order_value_php"],
      row_dims: ["month"],
      col_dims: [],
      filters: { status_group: ["Completed"] },
      mode: "rollup",
      top_n: 12,
      compare: "MoM",
      chartType: "line",
      heatmap: false,
    },
  },
];

const DIM_GROUPS: { label: string; dims: OlapDimId[] }[] = [
  { label: "Time", dims: ["year", "quarter", "month", "week", "day", "weekday"] },
  { label: "Catalog & Org", dims: ["sector", "org_name", "category", "sub_group", "item_name"] },
  {
    label: "Customer & Ops",
    dims: ["customer_segment", "customer_name", "channel", "payment_method", "status_group", "raw_status"],
  },
];

export function OlapExplorerClient({
  initialConfig,
  initialResult,
  initialLastRun,
  initialSavedViews,
}: OlapExplorerClientProps) {
  const { pushToast } = useToast();
  const {
    config,
    setConfig,
    result,
    facets,
    lastRun,
    loading,
    refreshing,
    error,
    refreshCube,
  } = useOlapQuery(initialConfig, initialResult, initialLastRun);

  const [savedViews, setSavedViews] = useState<OlapSavedView[]>(initialSavedViews);
  const [viewName, setViewName] = useState("");
  const [drillPath, setDrillPath] = useState<DrillStep[]>([]);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [activeFacetDim, setActiveFacetDim] = useState<OlapDimId>("org_name");
  const [workbenchTab, setWorkbenchTab] = useState<WorkbenchTab>("axes");
  const [axisPicker, setAxisPicker] = useState<"row_dims" | "col_dims">("row_dims");
  const [isPending, startTransition] = useTransition();

  const matrix = useMemo(() => (result ? buildPivotMatrix(result) : null), [result]);
  const totals = result?.totals;

  const firstRowDim = config.row_dims[0];
  const firstRowMeta = OLAP_DIMENSIONS.find((d) => d.id === firstRowDim);
  const canDrillFirstRow = Boolean(firstRowMeta?.drillDownTo);
  const drillTargetLabel = OLAP_DIMENSIONS.find((d) => d.id === firstRowMeta?.drillDownTo)?.label;

  const lastGrowthPct = useMemo(() => {
    if (!config.compare || !result?.rows) return null;
    const withGrowth = result.rows.filter(
      (r) => !r.is_grand_total && !r.is_subtotal && r.growth_pct !== null && r.growth_pct !== undefined
    );
    const last = withGrowth[withGrowth.length - 1];
    return last ? Number(last.growth_pct) : null;
  }, [config.compare, result]);

  const activeFilterEntries = useMemo(() => {
    const out: { key: string; label: string; values: string[] }[] = [];
    for (const [k, v] of Object.entries(config.filters ?? {})) {
      if (!v) continue;
      const label =
        k === "date_from"
          ? "From"
          : k === "date_to"
          ? "To"
          : OLAP_DIMENSIONS.find((d) => d.id === k)?.label ?? k;
      if (Array.isArray(v) && v.length > 0) out.push({ key: k, label, values: v });
      else if (typeof v === "string" && v.trim()) out.push({ key: k, label, values: [v] });
    }
    return out;
  }, [config.filters]);

  function dimLabel(id: OlapDimId) {
    return OLAP_DIMENSIONS.find((d) => d.id === id)?.label ?? id;
  }

  function toggleMeasure(id: OlapMeasureId) {
    setConfig((prev) => {
      const has = prev.measures.includes(id);
      if (has && prev.measures.length === 1) return prev;
      return {
        ...prev,
        measures: has ? prev.measures.filter((m) => m !== id) : [...prev.measures, id],
      };
    });
  }

  function toggleAxisDim(axis: "row_dims" | "col_dims", id: OlapDimId) {
    const other = axis === "row_dims" ? "col_dims" : "row_dims";
    setConfig((prev) => {
      const current = prev[axis];
      const has = current.includes(id);
      if (has) {
        if (axis === "row_dims" && current.length <= 1 && prev.col_dims.length === 0) return prev;
        return { ...prev, [axis]: current.filter((d) => d !== id) };
      }
      if (prev.row_dims.length + prev.col_dims.length >= 5) {
        pushToast("At most 5 total dimensions per query", "error");
        return prev;
      }
      return {
        ...prev,
        [axis]: [...current, id],
        [other]: prev[other].filter((d) => d !== id),
      };
    });
  }

  function swapAxes() {
    setConfig((prev) => ({
      ...prev,
      row_dims: prev.col_dims.length > 0 ? prev.col_dims : prev.row_dims,
      col_dims: prev.col_dims.length > 0 ? prev.row_dims : [],
    }));
  }

  function toggleFilterValue(dim: OlapDimId, val: string) {
    setConfig((prev) => {
      const existing = prev.filters[dim];
      const arr = Array.isArray(existing) ? existing : existing ? [existing] : [];
      const next = arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val];
      const nextFilters = { ...prev.filters };
      if (next.length === 0) delete nextFilters[dim];
      else nextFilters[dim] = next;
      return { ...prev, filters: nextFilters };
    });
  }

  function removeFilterKey(key: string) {
    setConfig((prev) => {
      const nextFilters = { ...prev.filters };
      delete nextFilters[key];
      return { ...prev, filters: nextFilters };
    });
  }

  function clearAllFilters() {
    setDrillPath([]);
    setConfig((prev) => ({ ...prev, filters: {} }));
  }

  function applyPreset(preset: OlapQueryConfig, label: string) {
    setDrillPath([]);
    setCollapsedGroups(new Set());
    setConfig(preset);
    pushToast(`Applied "${label}" view`);
  }

  function handleDrillDown(memberValue: string) {
    if (!firstRowDim || !firstRowMeta?.drillDownTo || !memberValue || memberValue === "Subtotal") {
      return;
    }
    const nextDim = firstRowMeta.drillDownTo;
    setDrillPath((prev) => [...prev, { dim: firstRowDim, value: memberValue, prevRowDims: config.row_dims }]);
    setConfig((prev) => ({
      ...prev,
      row_dims: [nextDim, ...prev.row_dims.slice(1).filter((d) => d !== nextDim)],
      col_dims: prev.col_dims.filter((d) => d !== nextDim),
      filters: { ...prev.filters, [firstRowDim]: [memberValue] },
    }));
  }

  function handleRollUpTo(index: number) {
    if (index < 0) {
      const rootDims = drillPath[0]?.prevRowDims ?? ["org_name"];
      const nextFilters = { ...config.filters };
      for (const step of drillPath) delete nextFilters[step.dim];
      setDrillPath([]);
      setConfig((prev) => ({ ...prev, row_dims: rootDims, filters: nextFilters }));
      return;
    }
    const targetStep = drillPath[index];
    const removed = drillPath.slice(index + 1);
    const nextFilters = { ...config.filters };
    for (const step of removed) delete nextFilters[step.dim];
    const nextDim = OLAP_DIMENSIONS.find((d) => d.id === targetStep.dim)?.drillDownTo ?? targetStep.dim;
    setDrillPath(drillPath.slice(0, index + 1));
    setConfig((prev) => ({ ...prev, row_dims: [nextDim], filters: nextFilters }));
  }

  function toggleCollapseGroup(groupLabel: string) {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupLabel)) next.delete(groupLabel);
      else next.add(groupLabel);
      return next;
    });
  }

  async function handleRefreshCube() {
    const res = await refreshCube();
    if (res.ok) {
      pushToast(`Sales cube refreshed (${(res.factRows ?? 0).toLocaleString("en-US")} fact rows)`);
    } else {
      pushToast(res.error ?? "Cube refresh failed", "error");
    }
  }

  function handleSaveView(e: React.FormEvent) {
    e.preventDefault();
    const clean = viewName.trim();
    if (!clean) return;
    startTransition(async () => {
      const res = await saveOlapViewAction(clean, config as unknown as Record<string, unknown>);
      if (!res.ok || !res.id) {
        pushToast(res.error ?? "Failed to save view", "error");
        return;
      }
      const now = new Date().toISOString();
      setSavedViews((prev) => [
        { id: res.id!, name: clean, config, created_at: now, updated_at: now },
        ...prev,
      ]);
      setViewName("");
      pushToast(`Saved view "${clean}"`);
    });
  }

  function handleDeleteView(viewId: string) {
    startTransition(async () => {
      const res = await deleteOlapViewAction(viewId);
      if (!res.ok) {
        pushToast(res.error ?? "Could not delete view", "error");
        return;
      }
      setSavedViews((prev) => prev.filter((v) => v.id !== viewId));
      pushToast("Saved view deleted");
    });
  }

  function handleExportCsv() {
    if (!matrix) return;
    const csv = aoaToCsv(pivotMatrixToAoa(matrix));
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sales-cube-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportExcel() {
    if (!matrix) return;
    const xml = aoaToExcelXml(pivotMatrixToAoa(matrix), "Sales Cube");
    const blob = new Blob([xml], { type: "application/vnd.ms-excel;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sales-cube-${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function getHeatmapStyle(val: number | null) {
    if (!config.heatmap || val === null || !matrix || matrix.maxCell <= matrix.minCell) return undefined;
    const ratio = Math.max(0, Math.min(1, (val - matrix.minCell) / (matrix.maxCell - matrix.minCell)));
    return { backgroundColor: `rgba(245, 165, 36, ${(0.05 + ratio * 0.28).toFixed(3)})` };
  }

  const refreshedLabel = lastRun?.refreshed_at
    ? new Date(lastRun.refreshed_at).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Manila",
      })
    : "Not yet refreshed";

  const isEmptyCube = !lastRun || (lastRun.fact_rows === 0 && (result?.rows?.length ?? 0) <= 1);
  const visibleFacetValues = (facets[activeFacetDim as keyof typeof facets] as string[] | undefined) ?? [];
  const activeAxisLabel = [
    config.row_dims.map(dimLabel).join(" › "),
    config.col_dims.length > 0 ? `× ${config.col_dims.map(dimLabel).join(" · ")}` : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      {/* Executive Header & Telemetry Strip */}
      <header className="animate-reveal flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#2e200f] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f5a524] ring-1 ring-[#f5a524]/30">
              Process 8.0 · OLAP Studio
            </span>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.035] px-3 py-1 font-mono text-[10.5px] text-[#91a0b7] ring-1 ring-white/[0.08]">
              <span className="size-1.5 rounded-full bg-[#32d583]" />
              <span>{refreshedLabel}</span>
              {lastRun && (
                <span className="text-[#f4f7fb]">
                  · {lastRun.fact_rows.toLocaleString("en-US")} facts
                </span>
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="hidden items-center gap-1.5 rounded-full bg-[#07101f] p-1 ring-1 ring-white/[0.07] md:flex">
              {Object.entries(SUBSIDIARY_LABELS).map(([slug, label]) => {
                const st = lastRun?.subsidiary_status?.[slug];
                const isSynced = st?.status === "synced";
                return (
                  <span
                    key={slug}
                    title={st?.error ?? `${label}: ${st?.rows ?? 0} staged rows`}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[10px] transition-colors ${
                      isSynced
                        ? "bg-[#0f2f25]/80 text-[#32d583]"
                        : "bg-[#2e200f]/80 text-[#f5a524]"
                    }`}
                  >
                    <span
                      className={`size-1.5 rounded-full ${
                        isSynced ? "animate-pulse bg-[#32d583]" : "bg-[#f5a524]"
                      }`}
                    />
                    {label}
                    {st && isSynced ? ` · ${st.rows.toLocaleString("en-US")}` : ""}
                  </span>
                );
              })}
            </div>

            <PillButton onClick={handleRefreshCube} disabled={refreshing}>
              {refreshing ? "Refreshing..." : "Refresh Cube"}
            </PillButton>
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <h1 className="text-[30px] font-semibold leading-[1.08] tracking-[-0.035em] text-[#f4f7fb] sm:text-[38px]">
              Sales Cube Analytics
            </h1>
            <p className="max-w-[620px] text-[13.5px] text-[#91a0b7]">
              Multi-subsidiary star schema explorer across Toyota, Iron Stock, and The Hungry Moon.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex flex-wrap items-center gap-1 rounded-full bg-white/[0.03] p-1 ring-1 ring-white/[0.08]">
              {QUICK_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => applyPreset(p.config, p.label)}
                  className="cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-medium text-[#91a0b7] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-white/[0.06] hover:text-[#f4f7fb] active:scale-[0.97]"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 rounded-full bg-[#0a1322] p-1 ring-1 ring-white/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={!matrix || matrix.rows.length === 0}
                className="cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-semibold text-[#f4f7fb] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-white/[0.08] active:scale-[0.97] disabled:opacity-40"
              >
                CSV
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={!matrix || matrix.rows.length === 0}
                className="cursor-pointer rounded-full bg-[#2e200f] px-3 py-1.5 text-[11px] font-semibold text-[#f5a524] ring-1 ring-[#f5a524]/30 transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-[#3c2a13] active:scale-[0.97] disabled:opacity-40"
              >
                Excel
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Empty Cube / Error Notices */}
      {isEmptyCube && (
        <DoubleBezel
          tone="amber"
          className="animate-reveal"
          innerClassName="flex flex-wrap items-center justify-between gap-4 px-6 py-4"
        >
          <p className="text-[13px] text-[#f4f7fb]">
            The OLAP star schema is ready but has no staged rows yet. Click{" "}
            <strong className="text-[#f5a524]">Refresh Cube</strong> to load live transactions from
            all three subsidiaries.
          </p>
          <PillButton onClick={handleRefreshCube} disabled={refreshing}>
            {refreshing ? "Loading warehouse..." : "Populate Sales Cube"}
          </PillButton>
        </DoubleBezel>
      )}

      {error && (
        <DoubleBezel tone="amber" innerClassName="px-5 py-3 text-[12.5px] text-red-300">
          {error}
        </DoubleBezel>
      )}

      {/* Staggered Executive KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          featured
          delayMs={50}
          label="Completed revenue"
          value={formatRevenueCompact(Math.round(Number(totals?.completed_revenue_php ?? 0) * 100))}
          detail={
            lastGrowthPct !== null
              ? `${formatOlapMeasure("completed_revenue_php", Number(totals?.completed_revenue_php ?? 0))} · ${lastGrowthPct >= 0 ? "+" : ""}${lastGrowthPct}% ${config.compare}`
              : activeFilterEntries.length > 0
              ? `${formatOlapMeasure("completed_revenue_php", Number(totals?.completed_revenue_php ?? 0))} · ${activeFilterEntries.length} filter${activeFilterEntries.length === 1 ? "" : "s"}`
              : `${formatOlapMeasure("completed_revenue_php", Number(totals?.completed_revenue_php ?? 0))} total`
          }
          icon="peso-sign"
        />
        <KpiCard
          delayMs={100}
          label="Total orders"
          value={formatOlapMeasure("order_count", Number(totals?.order_count ?? 0))}
          detail={`Gross ${formatOlapMeasure("revenue_php", Number(totals?.revenue_php ?? totals?.completed_revenue_php ?? 0))}`}
          icon="check-circle"
        />
        <KpiCard
          delayMs={150}
          label="Units / quantity"
          value={formatOlapMeasure("quantity", Number(totals?.quantity ?? 0))}
          detail="Vehicles, SKUs & dishes"
          icon="boxes"
        />
        <KpiCard
          delayMs={200}
          label="Avg order value"
          value={formatOlapMeasure("avg_order_value_php", Number(totals?.avg_order_value_php ?? 0))}
          detail={config.compare ? `Period compare: ${config.compare}` : "Completed rev / orders"}
          icon="gauge"
        />
      </section>

      {/* Asymmetrical Bento Stage: Linked Canvas (8 cols) + Machined Query Workbench (4 cols) */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <DoubleBezel
          style={{ animationDelay: "180ms" }}
          className="animate-reveal min-w-0 xl:col-span-8"
          innerClassName="p-5 sm:p-6"
        >
          {matrix ? (
            <OlapLinkedChart
              matrix={matrix}
              chartType={config.chartType ?? "bar"}
              onChartTypeChange={(next) => setConfig((prev) => ({ ...prev, chartType: next }))}
              onDrillMember={handleDrillDown}
              canDrill={canDrillFirstRow}
              drillTargetLabel={drillTargetLabel}
            />
          ) : (
            <div className="flex h-[340px] items-center justify-center text-[13px] text-[#607089]">
              Loading sales cube visualization...
            </div>
          )}
        </DoubleBezel>

        <DoubleBezel
          style={{ animationDelay: "230ms" }}
          className="animate-reveal min-w-0 xl:col-span-4"
          innerClassName="flex flex-col gap-4 p-5"
        >
          {/* Tab Switcher */}
          <div className="grid grid-cols-3 gap-1 rounded-full bg-[#060c18] p-1 ring-1 ring-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
            {(
              [
                ["axes", "Axes"],
                ["filters", `Slice${activeFilterEntries.length ? ` (${activeFilterEntries.length})` : ""}`],
                ["views", `Views${savedViews.length ? ` (${savedViews.length})` : ""}`],
              ] as const
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => setWorkbenchTab(tabId)}
                className={`cursor-pointer rounded-full py-1.5 text-[11px] font-medium transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.97] ${
                  workbenchTab === tabId
                    ? "bg-[#2e200f] font-semibold text-[#f5a524] ring-1 ring-[#f5a524]/35"
                    : "text-[#91a0b7] hover:text-[#f4f7fb]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {workbenchTab === "axes" && (
            <div className="flex flex-1 flex-col gap-3.5">
              {/* Active Rows & Columns Wells */}
              <div className="flex flex-col gap-2 rounded-[16px] bg-[#060c18] p-3 ring-1 ring-white/[0.06]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAxisPicker("row_dims")}
                      className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] transition-colors ${
                        axisPicker === "row_dims"
                          ? "bg-[#2e200f] text-[#f5a524] ring-1 ring-[#f5a524]/35"
                          : "text-[#91a0b7] hover:text-[#f4f7fb]"
                      }`}
                    >
                      Rows ({config.row_dims.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAxisPicker("col_dims")}
                      className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] transition-colors ${
                        axisPicker === "col_dims"
                          ? "bg-[#0f2f25] text-[#32d583] ring-1 ring-[#32d583]/35"
                          : "text-[#91a0b7] hover:text-[#f4f7fb]"
                      }`}
                    >
                      Cols ({config.col_dims.length})
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={swapAxes}
                    disabled={config.col_dims.length === 0}
                    className="cursor-pointer rounded-full bg-white/[0.05] px-2.5 py-0.5 text-[10.5px] font-medium text-[#f4f7fb] ring-1 ring-white/[0.08] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:ring-[#f5a524]/40 active:scale-[0.97] disabled:opacity-35"
                  >
                    Swap ↔
                  </button>
                </div>

                {/* Selected Chips */}
                <div className="flex flex-wrap gap-1.5">
                  {config.row_dims.map((id) => (
                    <button
                      key={`sel-r-${id}`}
                      type="button"
                      onClick={() => toggleAxisDim("row_dims", id)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#2e200f] px-2.5 py-0.5 text-[11px] font-medium text-[#f5a524] ring-1 ring-[#f5a524]/35"
                    >
                      <span>{dimLabel(id)}</span>
                      <span className="text-[9px] opacity-70">✕</span>
                    </button>
                  ))}
                  {config.col_dims.map((id) => (
                    <button
                      key={`sel-c-${id}`}
                      type="button"
                      onClick={() => toggleAxisDim("col_dims", id)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#0f2f25] px-2.5 py-0.5 text-[11px] font-medium text-[#32d583] ring-1 ring-[#32d583]/35"
                    >
                      <span>{dimLabel(id)}</span>
                      <span className="text-[9px] opacity-70">✕</span>
                    </button>
                  ))}
                </div>

                {/* Compact Grouped Dimension Picker */}
                <div className="mt-1 flex max-h-[145px] flex-col gap-2 overflow-y-auto border-t border-white/[0.06] pt-2 pr-1 [scrollbar-color:rgba(255,255,255,0.14)_transparent] [scrollbar-width:thin]">
                  {DIM_GROUPS.map((grp) => {
                    const list =
                      axisPicker === "col_dims"
                        ? grp.dims.filter((d) => PIVOT_COL_DIMS.includes(d))
                        : grp.dims;
                    if (list.length === 0) return null;
                    return (
                      <div key={grp.label} className="flex flex-col gap-1">
                        <span className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-[#607089]">
                          {grp.label}
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {list.map((id) => {
                            const active = config[axisPicker].includes(id);
                            return (
                              <button
                                key={`${axisPicker}-${id}`}
                                type="button"
                                onClick={() => toggleAxisDim(axisPicker, id)}
                                className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[10.5px] ring-1 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                                  active
                                    ? axisPicker === "col_dims"
                                      ? "bg-[#0f2f25] font-semibold text-[#32d583] ring-[#32d583]/40"
                                      : "bg-[#2e200f] font-semibold text-[#f5a524] ring-[#f5a524]/40"
                                    : "bg-white/[0.025] text-[#91a0b7] ring-white/[0.07] hover:text-[#f4f7fb]"
                                }`}
                              >
                                {dimLabel(id)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Measures Tray */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#91a0b7]">
                  Measures <span className="text-[#607089]">(first drives chart &amp; heatmap)</span>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {OLAP_MEASURES.map((m) => {
                    const idx = config.measures.indexOf(m.id);
                    const active = idx >= 0;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleMeasure(m.id)}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] ring-1 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.97] ${
                          idx === 0
                            ? "bg-[#152642] font-semibold text-[#60a5fa] ring-[#60a5fa]/50"
                            : active
                            ? "bg-white/[0.07] font-medium text-[#f4f7fb] ring-white/[0.16]"
                            : "bg-white/[0.02] text-[#91a0b7] ring-white/[0.06] hover:text-[#f4f7fb]"
                        }`}
                      >
                        {idx === 0 && <span className="size-1.5 rounded-full bg-[#60a5fa]" />}
                        {m.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Analytics Controls */}
              <div className="mt-auto grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-3">
                <select
                  id="olap-compare-mode"
                  name="olap_compare_mode"
                  aria-label="Period comparison"
                  value={config.compare ?? ""}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, compare: e.target.value as OlapCompareMode }))
                  }
                  className="h-[34px] min-w-0 cursor-pointer rounded-full bg-[#060c18] px-2.5 text-[11px] text-[#f4f7fb] ring-1 ring-white/[0.1] [color-scheme:dark] focus:ring-[#f5a524]/50 focus:outline-none"
                >
                  <option value="">Compare: Off</option>
                  <option value="MoM">Compare: MoM %</option>
                  <option value="QoQ">Compare: QoQ %</option>
                  <option value="YoY">Compare: YoY %</option>
                </select>

                <select
                  id="olap-top-n"
                  name="olap_top_n"
                  aria-label="Top or bottom rows"
                  value={config.top_n ?? ""}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      top_n: e.target.value ? Number(e.target.value) : null,
                    }))
                  }
                  className="h-[34px] min-w-0 cursor-pointer rounded-full bg-[#060c18] px-2.5 text-[11px] text-[#f4f7fb] ring-1 ring-white/[0.1] [color-scheme:dark] focus:ring-[#f5a524]/50 focus:outline-none"
                >
                  <option value="">Limit: All</option>
                  <option value="5">Top 5</option>
                  <option value="10">Top 10</option>
                  <option value="20">Top 20</option>
                  <option value="-5">Bottom 5</option>
                </select>

                <button
                  type="button"
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      mode: prev.mode === "cube" ? "rollup" : "cube",
                    }))
                  }
                  className={`h-[32px] cursor-pointer rounded-full text-[11px] font-semibold ring-1 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                    config.mode === "cube"
                      ? "bg-[#2e200f] text-[#f5a524] ring-[#f5a524]/40"
                      : "bg-[#060c18] text-[#91a0b7] ring-white/[0.08] hover:text-[#f4f7fb]"
                  }`}
                >
                  {config.mode === "cube" ? "Mode: CUBE" : "Mode: ROLLUP"}
                </button>

                <button
                  type="button"
                  onClick={() => setConfig((prev) => ({ ...prev, heatmap: !prev.heatmap }))}
                  className={`h-[32px] cursor-pointer rounded-full text-[11px] font-semibold ring-1 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                    config.heatmap
                      ? "bg-[#2e200f] text-[#f5a524] ring-[#f5a524]/40"
                      : "bg-[#060c18] text-[#91a0b7] ring-white/[0.08] hover:text-[#f4f7fb]"
                  }`}
                >
                  Heatmap: {config.heatmap ? "ON" : "OFF"}
                </button>
              </div>
            </div>
          )}

          {workbenchTab === "filters" && (
            <div className="flex flex-1 flex-col gap-3.5">
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-[#607089]">
                    From date
                  </span>
                  <input
                    id="olap-date-from"
                    name="olap_date_from"
                    type="date"
                    aria-label="Filter from date"
                    value={config.filters.date_from ?? ""}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        filters: { ...prev.filters, date_from: e.target.value || undefined },
                      }))
                    }
                    className="h-[34px] rounded-[12px] bg-[#060c18] px-2.5 font-mono text-[11px] text-[#f4f7fb] ring-1 ring-white/[0.1] [color-scheme:dark] focus:ring-[#f5a524]/50 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-[#607089]">
                    To date
                  </span>
                  <input
                    id="olap-date-to"
                    name="olap_date_to"
                    type="date"
                    aria-label="Filter to date"
                    value={config.filters.date_to ?? ""}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        filters: { ...prev.filters, date_to: e.target.value || undefined },
                      }))
                    }
                    className="h-[34px] rounded-[12px] bg-[#060c18] px-2.5 font-mono text-[11px] text-[#f4f7fb] ring-1 ring-white/[0.1] [color-scheme:dark] focus:ring-[#f5a524]/50 focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SLICE_FACETS.map((f) => {
                  const curr = config.filters[f.dim];
                  const count = Array.isArray(curr) ? curr.length : curr ? 1 : 0;
                  return (
                    <button
                      key={f.dim}
                      type="button"
                      onClick={() => setActiveFacetDim(f.dim)}
                      className={`cursor-pointer rounded-full px-2.5 py-1 text-[10.5px] ring-1 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                        activeFacetDim === f.dim
                          ? "bg-white/[0.1] font-semibold text-[#f4f7fb] ring-white/[0.22]"
                          : "bg-white/[0.025] text-[#91a0b7] ring-white/[0.07] hover:text-[#f4f7fb]"
                      }`}
                    >
                      {f.label}
                      {count > 0 && <span className="ml-1 text-[#f5a524]">· {count}</span>}
                    </button>
                  );
                })}
              </div>

              <div className="flex max-h-[175px] flex-1 flex-wrap content-start gap-1.5 overflow-y-auto rounded-[14px] bg-[#060c18] p-3 ring-1 ring-white/[0.06] [scrollbar-color:rgba(255,255,255,0.14)_transparent] [scrollbar-width:thin]">
                {visibleFacetValues.length === 0 ? (
                  <p className="text-[11.5px] text-[#607089]">No facet values available.</p>
                ) : (
                  visibleFacetValues.slice(0, 32).map((val) => {
                    const curr = config.filters[activeFacetDim];
                    const selected = Array.isArray(curr) ? curr.includes(val) : curr === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => toggleFilterValue(activeFacetDim, val)}
                        className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] ring-1 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                          selected
                            ? "bg-[#2e200f] font-semibold text-[#f5a524] ring-[#f5a524]/45"
                            : "bg-white/[0.03] text-[#91a0b7] ring-white/[0.08] hover:text-[#f4f7fb]"
                        }`}
                      >
                        {val}
                      </button>
                    );
                  })
                )}
              </div>

              {activeFilterEntries.length > 0 && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="mt-auto cursor-pointer rounded-full bg-red-500/10 py-1.5 text-[11.5px] font-semibold text-red-300 ring-1 ring-red-500/25 transition-colors hover:bg-red-500/15"
                >
                  Clear all filters ({activeFilterEntries.length})
                </button>
              )}
            </div>
          )}

          {workbenchTab === "views" && (
            <div className="flex flex-1 flex-col gap-3">
              <form onSubmit={handleSaveView} className="flex gap-2">
                <input
                  id="olap-saved-view-name"
                  name="olap_saved_view_name"
                  value={viewName}
                  onChange={(e) => setViewName(e.target.value)}
                  maxLength={80}
                  placeholder="Name current view..."
                  aria-label="Saved view name"
                  className="h-[36px] min-w-0 flex-1 rounded-full bg-[#060c18] px-3.5 text-[12px] text-[#f4f7fb] placeholder-[#607089] ring-1 ring-white/[0.1] focus:ring-[#f5a524]/60 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isPending || !viewName.trim()}
                  className="cursor-pointer rounded-full bg-[#2e200f] px-4 text-[11.5px] font-semibold text-[#f5a524] ring-1 ring-[#f5a524]/35 transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-[#3b2913] active:scale-[0.97] disabled:opacity-45"
                >
                  Save
                </button>
              </form>

              <div className="flex max-h-[250px] flex-1 flex-col gap-1.5 overflow-y-auto pr-0.5 [scrollbar-color:rgba(255,255,255,0.14)_transparent] [scrollbar-width:thin]">
                {savedViews.length === 0 ? (
                  <p className="rounded-[14px] bg-[#060c18] p-4 text-[12px] leading-relaxed text-[#607089] ring-1 ring-white/[0.06]">
                    No saved presets yet. Arrange rows, columns, and filters, then save a view for
                    instant one-click recall.
                  </p>
                ) : (
                  savedViews.map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center justify-between gap-2 rounded-[13px] bg-[#060c18] px-3.5 py-2.5 ring-1 ring-white/[0.07] transition-colors hover:ring-[#f5a524]/30"
                    >
                      <button
                        type="button"
                        onClick={() => applyPreset(v.config, v.name)}
                        className="min-w-0 flex-1 cursor-pointer truncate text-left text-[12px] font-medium text-[#f4f7fb] hover:text-[#f5a524]"
                      >
                        {v.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteView(v.id)}
                        disabled={isPending}
                        aria-label={`Delete ${v.name}`}
                        className="cursor-pointer px-1 text-[11px] text-[#607089] hover:text-red-300"
                      >
                        ✕
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </DoubleBezel>
      </section>

      {/* Active Drill Breadcrumb & Slice Summary Strip (always visible when active) */}
      {(drillPath.length > 0 || activeFilterEntries.length > 0) && (
        <DoubleBezel innerClassName="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
            {drillPath.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pr-2 border-r border-white/[0.08]">
                <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#607089]">
                  Drill
                </span>
                <button
                  type="button"
                  onClick={() => handleRollUpTo(-1)}
                  className="cursor-pointer rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[#f4f7fb] hover:text-[#f5a524]"
                >
                  All
                </button>
                {drillPath.map((step, idx) => (
                  <span key={`${step.dim}-${step.value}-${idx}`} className="inline-flex items-center gap-1.5">
                    <span className="text-[#607089]">›</span>
                    <button
                      type="button"
                      onClick={() => handleRollUpTo(idx)}
                      className="cursor-pointer rounded-full bg-[#2e200f] px-2.5 py-0.5 font-medium text-[#f5a524] ring-1 ring-[#f5a524]/30"
                    >
                      {step.value}
                    </button>
                  </span>
                ))}
              </div>
            )}

            {activeFilterEntries.map((entry) => (
              <button
                key={entry.key}
                type="button"
                onClick={() => removeFilterKey(entry.key)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-[#f4f7fb] ring-1 ring-white/[0.1] hover:ring-red-400/40"
              >
                <span className="text-[#91a0b7]">{entry.label}:</span>
                <span className="font-medium text-[#f5a524]">{entry.values.join(", ")}</span>
                <span className="text-[9.5px] text-[#607089]">✕</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={clearAllFilters}
            className="cursor-pointer rounded-full bg-red-500/10 px-3 py-1 text-[11px] font-semibold text-red-300 ring-1 ring-red-500/25 hover:bg-red-500/15"
          >
            Clear all
          </button>
        </DoubleBezel>
      )}

      {/* Full-Width Machined OLAP Pivot Matrix */}
      <DoubleBezel
        style={{ animationDelay: "280ms" }}
        className="animate-reveal min-w-0"
        innerClassName="flex flex-col gap-4 p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#91a0b7] ring-1 ring-white/[0.08]">
                {activeAxisLabel}
              </span>
              {loading && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#2e200f] px-2.5 py-0.5 font-mono text-[10px] text-[#f5a524] ring-1 ring-[#f5a524]/30">
                  <span className="size-1.5 animate-pulse rounded-full bg-[#f5a524]" />
                  Querying cube…
                </span>
              )}
            </div>
            <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#f4f7fb]">
              OLAP Pivot Matrix
            </h2>
          </div>

          {config.heatmap && (
            <div className="flex items-center gap-2 rounded-full bg-[#060c18] px-3 py-1.5 text-[10px] text-[#91a0b7] ring-1 ring-white/[0.07]">
              <span>Heatmap</span>
              <span className="flex items-center gap-0.5">
                {[0.08, 0.16, 0.24, 0.34].map((op) => (
                  <span
                    key={op}
                    className="h-2.5 w-3.5 rounded-[3px]"
                    style={{ backgroundColor: `rgba(245, 165, 36, ${op})` }}
                  />
                ))}
              </span>
              <span className="font-mono text-[#f5a524]">High</span>
            </div>
          )}
        </div>

        <div className="max-h-[560px] overflow-auto rounded-[16px] bg-[#060c18] ring-1 ring-white/[0.07] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] [scrollbar-color:rgba(255,255,255,0.14)_transparent] [scrollbar-width:thin]">
          {!matrix || (matrix.rows.length === 0 && !matrix.grandTotalRow) ? (
            <p className="px-4 py-14 text-center text-[13px] text-[#607089]">
              No rows match your current slice &amp; dice filters.
            </p>
          ) : (
            <table className="w-full min-w-[700px] border-collapse text-left">
              <thead className="sticky top-0 z-20 bg-[#0b1526] text-[10px] font-semibold uppercase tracking-[0.16em] text-[#91a0b7]">
                <tr className="border-b border-white/[0.08]">
                  {matrix.rowDims.map((dim, idx) => (
                    <th
                      key={dim}
                      className={`px-4 py-3.5 ${
                        idx === 0
                          ? "sticky left-0 z-30 border-r border-white/[0.06] bg-[#0b1526]"
                          : ""
                      }`}
                    >
                      {dimLabel(dim)}
                    </th>
                  ))}
                  {matrix.colKeys.length > 0 ? (
                    <>
                      {matrix.colKeys.map((ck) => (
                        <th key={ck} className="px-4 py-3.5 text-right font-mono">
                          {ck}
                        </th>
                      ))}
                      <th className="px-4 py-3.5 text-right text-[#f4f7fb]">Total</th>
                      <th className="px-4 py-3.5 text-right">% Share</th>
                    </>
                  ) : (
                    <>
                      {matrix.measures.map((m, idx) => (
                        <th
                          key={m}
                          className={`px-4 py-3.5 text-right ${idx === 0 ? "text-[#f4f7fb]" : ""}`}
                        >
                          {OLAP_MEASURES.find((x) => x.id === m)?.shortLabel ?? m}
                        </th>
                      ))}
                      <th className="px-4 py-3.5 text-right">% Share</th>
                      <th className="px-4 py-3.5 text-right">Running</th>
                      {config.compare && <th className="px-4 py-3.5 text-right">{config.compare}</th>}
                    </>
                  )}
                </tr>
              </thead>

              <tbody>
                {matrix.rows.map((r) => {
                  const groupKey = r.labels[0] ?? "";
                  const isMultiRow = matrix.rowDims.length > 1;
                  const isChildHidden =
                    isMultiRow && !r.isSubtotal && collapsedGroups.has(groupKey);
                  if (isChildHidden) return null;

                  const sharePct = Math.max(0, Math.min(100, Number(r.pctOfTotal ?? 0)));

                  return (
                    <tr
                      key={r.rowKey}
                      className={`border-t border-white/[0.045] text-[12.5px] transition-colors duration-200 hover:bg-white/[0.03] ${
                        r.isSubtotal
                          ? "bg-[#111c2f]/80 font-semibold text-[#f5a524]"
                          : "text-[#f4f7fb]"
                      }`}
                    >
                      {r.labels.map((lbl, idx) => (
                        <td
                          key={idx}
                          className={`px-4 py-3 ${
                            idx === 0
                              ? `sticky left-0 z-10 border-r border-white/[0.05] font-medium ${
                                  r.isSubtotal ? "bg-[#111c2f]" : "bg-[#060c18]"
                                }`
                              : "text-[#91a0b7]"
                          }`}
                        >
                          {idx === 0 ? (
                            <div className="flex items-center gap-2">
                              {isMultiRow && r.isSubtotal && (
                                <button
                                  type="button"
                                  onClick={() => toggleCollapseGroup(groupKey)}
                                  className="flex size-5 cursor-pointer items-center justify-center rounded-full bg-[#2e200f] font-mono text-[10px] text-[#f5a524] ring-1 ring-[#f5a524]/30"
                                  aria-label={`Toggle ${groupKey}`}
                                >
                                  {collapsedGroups.has(groupKey) ? "▸" : "▾"}
                                </button>
                              )}
                              {canDrillFirstRow && !r.isSubtotal ? (
                                <button
                                  type="button"
                                  onClick={() => handleDrillDown(lbl)}
                                  className="group inline-flex cursor-pointer items-center gap-1.5 text-left transition-colors hover:text-[#f5a524]"
                                >
                                  <span>{lbl}</span>
                                  <span className="text-[10px] text-[#f5a524] opacity-0 transition-all duration-300 group-hover:translate-x-0.5 group-hover:opacity-100">
                                    →
                                  </span>
                                </button>
                              ) : (
                                <span>{lbl}</span>
                              )}
                            </div>
                          ) : (
                            lbl
                          )}
                        </td>
                      ))}

                      {matrix.colKeys.length > 0 ? (
                        <>
                          {matrix.colKeys.map((ck) => {
                            const val = r.cells[ck] ?? null;
                            return (
                              <td
                                key={ck}
                                style={r.isSubtotal ? undefined : getHeatmapStyle(val)}
                                className="px-4 py-3 text-right font-mono tabular-nums"
                              >
                                {formatOlapMeasure(matrix.primaryMeasure, val)}
                              </td>
                            );
                          })}
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                            {formatOlapMeasure(matrix.primaryMeasure, r.metrics[matrix.primaryMeasure])}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-[#91a0b7] tabular-nums">
                            <div className="ml-auto flex w-[70px] flex-col items-end gap-1">
                              <span>{r.pctOfTotal != null ? `${r.pctOfTotal}%` : "—"}</span>
                              <span className="h-[2.5px] w-full overflow-hidden rounded-full bg-white/[0.06]">
                                <span
                                  className="block h-full rounded-full bg-[#f5a524]/75"
                                  style={{ width: `${sharePct}%` }}
                                />
                              </span>
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          {matrix.measures.map((m, mIdx) => {
                            const val = r.metrics[m] ?? null;
                            return (
                              <td
                                key={m}
                                style={mIdx === 0 && !r.isSubtotal ? getHeatmapStyle(val) : undefined}
                                className={`px-4 py-3 text-right font-mono tabular-nums ${
                                  mIdx === 0 ? "font-semibold" : ""
                                }`}
                              >
                                {formatOlapMeasure(m, val)}
                              </td>
                            );
                          })}
                          <td className="px-4 py-3 text-right font-mono text-[#91a0b7] tabular-nums">
                            <div className="ml-auto flex w-[70px] flex-col items-end gap-1">
                              <span>{r.pctOfTotal != null ? `${r.pctOfTotal}%` : "—"}</span>
                              <span className="h-[2.5px] w-full overflow-hidden rounded-full bg-white/[0.06]">
                                <span
                                  className="block h-full rounded-full bg-[#f5a524]/75"
                                  style={{ width: `${sharePct}%` }}
                                />
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-[#91a0b7] tabular-nums">
                            {r.runningTotal != null
                              ? formatOlapMeasure(matrix.primaryMeasure, r.runningTotal)
                              : "—"}
                          </td>
                          {config.compare && (
                            <td className="px-4 py-3 text-right font-mono tabular-nums">
                              {r.growthPct != null ? (
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${
                                    r.growthPct >= 0
                                      ? "bg-[#0f2f25] text-[#32d583] ring-[#32d583]/30"
                                      : "bg-red-500/10 text-red-300 ring-red-500/30"
                                  }`}
                                >
                                  {r.growthPct >= 0 ? "+" : ""}
                                  {r.growthPct}%
                                </span>
                              ) : (
                                <span className="text-[#607089]">—</span>
                              )}
                            </td>
                          )}
                        </>
                      )}
                    </tr>
                  );
                })}

                {matrix.grandTotalRow && (
                  <tr className="sticky bottom-0 z-20 border-t-2 border-[#f5a524]/45 bg-[#101c31] text-[12.5px] font-semibold text-[#f5a524]">
                    {matrix.grandTotalRow.labels.map((lbl, idx) => (
                      <td
                        key={idx}
                        className={`px-4 py-3.5 ${
                          idx === 0
                            ? "sticky left-0 z-30 border-r border-white/[0.07] bg-[#101c31]"
                            : ""
                        }`}
                      >
                        {lbl}
                      </td>
                    ))}
                    {matrix.colKeys.length > 0 ? (
                      <>
                        {matrix.colKeys.map((ck) => (
                          <td key={ck} className="px-4 py-3.5 text-right font-mono tabular-nums">
                            {formatOlapMeasure(matrix.primaryMeasure, matrix.colTotals[ck] ?? 0)}
                          </td>
                        ))}
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                          {formatOlapMeasure(
                            matrix.primaryMeasure,
                            matrix.grandTotalRow.metrics[matrix.primaryMeasure]
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums">100%</td>
                      </>
                    ) : (
                      <>
                        {matrix.measures.map((m) => (
                          <td key={m} className="px-4 py-3.5 text-right font-mono tabular-nums">
                            {formatOlapMeasure(m, matrix.grandTotalRow?.metrics[m])}
                          </td>
                        ))}
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums">100%</td>
                        <td className="px-4 py-3.5 text-right font-mono">—</td>
                        {config.compare && <td className="px-4 py-3.5 text-right font-mono">—</td>}
                      </>
                    )}
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </DoubleBezel>
    </>
  );
}
