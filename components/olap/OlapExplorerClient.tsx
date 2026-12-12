"use client";

import { useMemo, useState, useTransition } from "react";
import { deleteOlapViewAction, saveOlapViewAction } from "@/app/actions";
import { KpiCard } from "@/components/KpiCard";
import { OlapLinkedChart } from "@/components/olap/OlapLinkedChart";
import { useOlapQuery } from "@/components/olap/useOlapQuery";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
import { PillButton } from "@/components/ui/PillButton";
import { useToast } from "@/components/ui/ToastProvider";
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
  const [isPending, startTransition] = useTransition();

  const matrix = useMemo(() => (result ? buildPivotMatrix(result) : null), [result]);
  const totals = result?.totals;

  const firstRowDim = config.row_dims[0];
  const firstRowMeta = OLAP_DIMENSIONS.find((d) => d.id === firstRowDim);
  const canDrillFirstRow = Boolean(firstRowMeta?.drillDownTo);

  const lastGrowthPct = useMemo(() => {
    if (!config.compare || !result?.rows) return null;
    const withGrowth = result.rows.filter(
      (r) => !r.is_grand_total && !r.is_subtotal && r.growth_pct !== null && r.growth_pct !== undefined
    );
    const last = withGrowth[withGrowth.length - 1];
    return last ? Number(last.growth_pct) : null;
  }, [config.compare, result]);

  const activeFilterEntries = useMemo(() => {
    const out: { key: string; values: string[] }[] = [];
    for (const [k, v] of Object.entries(config.filters ?? {})) {
      if (!v) continue;
      if (Array.isArray(v) && v.length > 0) out.push({ key: k, values: v });
      else if (typeof v === "string" && v.trim()) out.push({ key: k, values: [v] });
    }
    return out;
  }, [config.filters]);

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

  function clearAllFilters() {
    setDrillPath([]);
    setConfig((prev) => ({ ...prev, filters: {} }));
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
    return { backgroundColor: `rgba(245, 165, 36, ${(0.06 + ratio * 0.34).toFixed(3)})` };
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

  return (
    <>
      {/* Header & Cube Freshness Strip */}
      <header className="animate-reveal flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#2e200f] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f5a524] ring-1 ring-[#f5a524]/25">
              Process 8.0 · OLAP Warehouse
            </span>
            <span className="rounded-full bg-white/[0.04] px-3 py-1 font-mono text-[10.5px] text-[#91a0b7] ring-1 ring-white/[0.08]">
              Cube synced: {refreshedLabel}
              {lastRun ? ` · ${lastRun.fact_rows.toLocaleString("en-US")} facts` : ""}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {Object.entries(SUBSIDIARY_LABELS).map(([slug, label]) => {
              const st = lastRun?.subsidiary_status?.[slug];
              const isSynced = st?.status === "synced";
              return (
                <span
                  key={slug}
                  title={st?.error ?? `${label}: ${st?.rows ?? 0} staged rows`}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[10px] ring-1 ${
                    isSynced
                      ? "bg-[#0f2f25] text-[#32d583] ring-[#32d583]/30"
                      : "bg-[#2e200f] text-[#f5a524] ring-[#f5a524]/30"
                  }`}
                >
                  <span className={`size-1.5 rounded-full ${isSynced ? "bg-[#32d583]" : "bg-[#f5a524]"}`} />
                  {label} · {st ? (isSynced ? `${st.rows}` : st.status.replace("_", " ")) : "pending"}
                </span>
              );
            })}

            <PillButton onClick={handleRefreshCube} disabled={refreshing}>
              {refreshing ? "Refreshing cube..." : "Refresh cube"}
            </PillButton>
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-[#f4f7fb] sm:text-[34px]">
              Sales Cube Analytics
            </h1>
            <p className="text-[14px] text-[#91a0b7]">
              Multi-subsidiary OLAP explorer — roll-up, drill-down, slice, dice, pivot &amp; period growth
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!matrix || matrix.rows.length === 0}
              className="cursor-pointer rounded-full bg-white/[0.05] px-3.5 py-2 text-[11.5px] font-semibold text-[#f4f7fb] ring-1 ring-white/[0.1] hover:bg-white/[0.09] disabled:opacity-50"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={!matrix || matrix.rows.length === 0}
              className="cursor-pointer rounded-full bg-white/[0.05] px-3.5 py-2 text-[11.5px] font-semibold text-[#f4f7fb] ring-1 ring-white/[0.1] hover:bg-white/[0.09] disabled:opacity-50"
            >
              Export Excel
            </button>
          </div>
        </div>
      </header>

      {/* Empty Cube / Error Banners */}
      {isEmptyCube && (
        <DoubleBezel tone="amber" innerClassName="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <p className="text-[13px] text-[#f4f7fb]">
            The OLAP star schema is ready but has no staged rows yet. Click{" "}
            <strong className="text-[#f5a524]">Refresh cube</strong> to extract live sales from
            Toyota, Iron Stock, and The Hungry Moon.
          </p>
          <PillButton onClick={handleRefreshCube} disabled={refreshing}>
            {refreshing ? "Loading warehouse..." : "Populate sales cube"}
          </PillButton>
        </DoubleBezel>
      )}

      {error && (
        <DoubleBezel tone="amber" innerClassName="px-5 py-3 text-[12.5px] text-red-300">
          {error}
        </DoubleBezel>
      )}

      {/* KPI Summary Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          delayMs={40}
          label="Completed revenue"
          value={formatOlapMeasure("completed_revenue_php", Number(totals?.completed_revenue_php ?? 0))}
          detail={
            lastGrowthPct !== null
              ? `${lastGrowthPct >= 0 ? "+" : ""}${lastGrowthPct}% ${config.compare} latest period`
              : `${activeFilterEntries.length > 0 ? "Filtered slice" : "All subsidiaries"}`
          }
          icon="peso-sign"
        />
        <KpiCard
          delayMs={90}
          label="Orders"
          value={formatOlapMeasure("order_count", Number(totals?.order_count ?? 0))}
          detail={`Gross ${formatOlapMeasure("revenue_php", Number(totals?.revenue_php ?? totals?.completed_revenue_php ?? 0))}`}
          icon="check-circle"
        />
        <KpiCard
          delayMs={140}
          label="Units / quantity"
          value={formatOlapMeasure("quantity", Number(totals?.quantity ?? 0))}
          detail="Across selected slice"
          icon="boxes"
        />
        <KpiCard
          delayMs={190}
          label="Avg order value"
          value={formatOlapMeasure("avg_order_value_php", Number(totals?.avg_order_value_php ?? 0))}
          detail={config.compare ? `Comparing ${config.compare}` : "Completed rev / orders"}
          icon="gauge"
        />
      </section>

      {/* Field Panel & Saved Views */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <DoubleBezel className="min-w-0 xl:col-span-8" innerClassName="flex flex-col gap-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#f5a524]">
                Pivot builder
              </p>
              <h2 className="text-[15px] font-semibold text-[#f4f7fb]">
                Rows, Columns, Measures &amp; Analytics
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={swapAxes}
                disabled={config.col_dims.length === 0}
                className="cursor-pointer rounded-full bg-white/[0.05] px-3 py-1.5 text-[11px] font-semibold text-[#f4f7fb] ring-1 ring-white/[0.1] hover:ring-[#f5a524]/40 disabled:opacity-40"
              >
                Swap Rows ↔ Cols
              </button>
              <button
                type="button"
                onClick={() =>
                  setConfig((prev) => ({
                    ...prev,
                    mode: prev.mode === "cube" ? "rollup" : "cube",
                  }))
                }
                className={`cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-semibold ring-1 ${
                  config.mode === "cube"
                    ? "bg-[#2e200f] text-[#f5a524] ring-[#f5a524]/40"
                    : "bg-white/[0.04] text-[#91a0b7] ring-white/[0.08]"
                }`}
              >
                Mode: {config.mode === "cube" ? "CUBE" : "ROLLUP"}
              </button>
              <button
                type="button"
                onClick={() => setConfig((prev) => ({ ...prev, heatmap: !prev.heatmap }))}
                className={`cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-semibold ring-1 ${
                  config.heatmap
                    ? "bg-[#2e200f] text-[#f5a524] ring-[#f5a524]/40"
                    : "bg-white/[0.04] text-[#91a0b7] ring-white/[0.08]"
                }`}
              >
                Heatmap {config.heatmap ? "ON" : "OFF"}
              </button>
            </div>
          </div>

          {/* Row Dimensions */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#91a0b7]">
              Row dimensions ({config.row_dims.length})
            </span>
            <div className="flex flex-wrap gap-1.5">
              {OLAP_DIMENSIONS.map((d) => {
                const active = config.row_dims.includes(d.id);
                return (
                  <button
                    key={`row-${d.id}`}
                    type="button"
                    onClick={() => toggleAxisDim("row_dims", d.id)}
                    className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] transition-colors ring-1 ${
                      active
                        ? "bg-[#2e200f] font-semibold text-[#f5a524] ring-[#f5a524]/40"
                        : "bg-white/[0.03] text-[#91a0b7] ring-white/[0.07] hover:text-[#f4f7fb]"
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Column Dimensions (Pivot) */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#91a0b7]">
              Column dimensions (Pivot · {config.col_dims.length})
            </span>
            <div className="flex flex-wrap gap-1.5">
              {PIVOT_COL_DIMS.map((id) => {
                const d = OLAP_DIMENSIONS.find((x) => x.id === id)!;
                const active = config.col_dims.includes(d.id);
                return (
                  <button
                    key={`col-${d.id}`}
                    type="button"
                    onClick={() => toggleAxisDim("col_dims", d.id)}
                    className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] transition-colors ring-1 ${
                      active
                        ? "bg-[#0f2f25] font-semibold text-[#32d583] ring-[#32d583]/40"
                        : "bg-white/[0.03] text-[#91a0b7] ring-white/[0.07] hover:text-[#f4f7fb]"
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Measures + Compare + Top-N */}
          <div className="grid grid-cols-1 gap-3 border-t border-white/[0.06] pt-3 md:grid-cols-[1fr_auto]">
            <div className="flex flex-col gap-1.5">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#91a0b7]">
                Measures (first = primary)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {OLAP_MEASURES.map((m) => {
                  const active = config.measures.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleMeasure(m.id)}
                      className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] ring-1 ${
                        active
                          ? "bg-[#152642] font-semibold text-[#60a5fa] ring-[#60a5fa]/40"
                          : "bg-white/[0.03] text-[#91a0b7] ring-white/[0.07] hover:text-[#f4f7fb]"
                      }`}
                    >
                      {m.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[10px] uppercase tracking-[0.14em] text-[#91a0b7]">Compare</span>
                <select
                  value={config.compare ?? ""}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, compare: e.target.value as OlapCompareMode }))
                  }
                  className="h-[34px] rounded-full bg-[#060c18] px-3 text-[11.5px] text-[#f4f7fb] ring-1 ring-white/[0.1] focus:outline-none"
                >
                  <option value="">None</option>
                  <option value="MoM">MoM %</option>
                  <option value="QoQ">QoQ %</option>
                  <option value="YoY">YoY %</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[10px] uppercase tracking-[0.14em] text-[#91a0b7]">Top / Bottom</span>
                <select
                  value={config.top_n ?? ""}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      top_n: e.target.value ? Number(e.target.value) : null,
                    }))
                  }
                  className="h-[34px] rounded-full bg-[#060c18] px-3 text-[11.5px] text-[#f4f7fb] ring-1 ring-white/[0.1] focus:outline-none"
                >
                  <option value="">All rows</option>
                  <option value="5">Top 5</option>
                  <option value="10">Top 10</option>
                  <option value="20">Top 20</option>
                  <option value="-5">Bottom 5</option>
                </select>
              </label>
            </div>
          </div>
        </DoubleBezel>

        {/* Saved Views Card */}
        <DoubleBezel className="min-w-0 xl:col-span-4" innerClassName="flex flex-col gap-3 p-5">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#60a5fa]">
              Saved views
            </p>
            <h2 className="text-[15px] font-semibold text-[#f4f7fb]">Presets &amp; snapshots</h2>
          </div>

          <form onSubmit={handleSaveView} className="flex gap-2">
            <input
              value={viewName}
              onChange={(e) => setViewName(e.target.value)}
              placeholder="e.g. Monthly by Org"
              aria-label="Saved view name"
              className="h-[36px] min-w-0 flex-1 rounded-full bg-[#060c18] px-3.5 text-[12px] text-[#f4f7fb] placeholder-[#607089] ring-1 ring-white/[0.1] focus:ring-[#f5a524]/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isPending || !viewName.trim()}
              className="cursor-pointer rounded-full bg-[#2e200f] px-3.5 text-[11.5px] font-semibold text-[#f5a524] ring-1 ring-[#f5a524]/35 hover:bg-[#3b2913] disabled:opacity-50"
            >
              Save
            </button>
          </form>

          <div className="flex max-h-[185px] flex-col gap-1.5 overflow-y-auto pr-1">
            {savedViews.length === 0 ? (
              <p className="rounded-[12px] bg-[#060c18] p-3 text-[11.5px] text-[#607089] ring-1 ring-white/[0.06]">
                No saved views yet. Configure rows, columns, and filters, then save a preset.
              </p>
            ) : (
              savedViews.map((v) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between gap-2 rounded-[12px] bg-[#060c18] px-3 py-2 ring-1 ring-white/[0.06]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setDrillPath([]);
                      setConfig(v.config);
                      pushToast(`Loaded view "${v.name}"`);
                    }}
                    className="min-w-0 flex-1 cursor-pointer truncate text-left text-[12px] font-medium text-[#f4f7fb] hover:text-[#f5a524]"
                  >
                    {v.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteView(v.id)}
                    disabled={isPending}
                    aria-label={`Delete ${v.name}`}
                    className="cursor-pointer text-[11px] text-[#607089] hover:text-red-300"
                  >
                    ✕
                  </button>
                </div>
              ))
            )}
          </div>
        </DoubleBezel>
      </section>

      {/* Slice & Dice Filter Bar + Drill Breadcrumb */}
      <DoubleBezel innerClassName="flex flex-col gap-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#91a0b7]">
              Slice &amp; Dice:
            </span>
            {SLICE_FACETS.map((f) => (
              <button
                key={f.dim}
                type="button"
                onClick={() => setActiveFacetDim(f.dim)}
                className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] ring-1 ${
                  activeFacetDim === f.dim
                    ? "bg-white/[0.1] font-semibold text-[#f4f7fb] ring-white/[0.2]"
                    : "bg-white/[0.03] text-[#91a0b7] ring-white/[0.07]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="Filter from date"
              value={config.filters.date_from ?? ""}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  filters: { ...prev.filters, date_from: e.target.value || undefined },
                }))
              }
              className="h-[32px] rounded-full bg-[#060c18] px-3 font-mono text-[11px] text-[#f4f7fb] ring-1 ring-white/[0.1]"
            />
            <span className="text-[11px] text-[#607089]">→</span>
            <input
              type="date"
              aria-label="Filter to date"
              value={config.filters.date_to ?? ""}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  filters: { ...prev.filters, date_to: e.target.value || undefined },
                }))
              }
              className="h-[32px] rounded-full bg-[#060c18] px-3 font-mono text-[11px] text-[#f4f7fb] ring-1 ring-white/[0.1]"
            />
            {activeFilterEntries.length > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="cursor-pointer rounded-full bg-red-500/10 px-3 py-1 text-[11px] font-semibold text-red-300 ring-1 ring-red-500/30"
              >
                Clear all ({activeFilterEntries.length})
              </button>
            )}
          </div>
        </div>

        {/* Multi-select chips for selected facet */}
        {visibleFacetValues.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {visibleFacetValues.slice(0, 24).map((val) => {
              const curr = config.filters[activeFacetDim];
              const selected = Array.isArray(curr) ? curr.includes(val) : curr === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => toggleFilterValue(activeFacetDim, val)}
                  className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] ring-1 ${
                    selected
                      ? "bg-[#2e200f] font-semibold text-[#f5a524] ring-[#f5a524]/45"
                      : "bg-[#060c18] text-[#91a0b7] ring-white/[0.08] hover:text-[#f4f7fb]"
                  }`}
                >
                  {val}
                </button>
              );
            })}
          </div>
        )}

        {/* Drill Breadcrumb */}
        {drillPath.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2.5 text-[11.5px]">
            <span className="text-[#607089]">Drill path:</span>
            <button
              type="button"
              onClick={() => handleRollUpTo(-1)}
              className="cursor-pointer rounded-full bg-white/[0.05] px-2.5 py-0.5 text-[#f4f7fb] hover:text-[#f5a524]"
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
      </DoubleBezel>

      {/* Linked Recharts Visualization */}
      {matrix && (
        <DoubleBezel innerClassName="p-5">
          <OlapLinkedChart
            matrix={matrix}
            chartType={config.chartType ?? "bar"}
            onChartTypeChange={(next) => setConfig((prev) => ({ ...prev, chartType: next }))}
            onDrillMember={handleDrillDown}
            canDrill={canDrillFirstRow}
          />
        </DoubleBezel>
      )}

      {/* Sticky Pivot Table */}
      <DoubleBezel className="min-w-0" innerClassName="flex flex-col gap-3 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-semibold text-[#f4f7fb]">OLAP Pivot Table</h2>
            <p className="text-[11.5px] text-[#91a0b7]">
              {canDrillFirstRow
                ? `Click any ${firstRowMeta?.label.toLowerCase()} row to drill down into ${OLAP_DIMENSIONS.find((d) => d.id === firstRowMeta?.drillDownTo)?.label}`
                : "Lowest hierarchy level reached — use Drill path above to roll up"}
            </p>
          </div>
          {loading && (
            <span className="rounded-full bg-[#2e200f] px-3 py-1 font-mono text-[10.5px] text-[#f5a524] ring-1 ring-[#f5a524]/30">
              Querying cube...
            </span>
          )}
        </div>

        <div className="max-h-[540px] overflow-auto rounded-[14px] bg-[#060c18] ring-1 ring-white/[0.06]">
          {!matrix || (matrix.rows.length === 0 && !matrix.grandTotalRow) ? (
            <p className="px-4 py-12 text-center text-[12.5px] text-[#607089]">
              No rows match your current filters.
            </p>
          ) : (
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead className="sticky top-0 z-20 bg-[#0b1526] text-[10px] font-semibold uppercase tracking-[0.14em] text-[#91a0b7]">
                <tr>
                  {matrix.rowDims.map((dim, idx) => (
                    <th
                      key={dim}
                      className={`px-4 py-3 ${idx === 0 ? "sticky left-0 z-30 bg-[#0b1526]" : ""}`}
                    >
                      {OLAP_DIMENSIONS.find((d) => d.id === dim)?.label ?? dim}
                    </th>
                  ))}
                  {matrix.colKeys.length > 0 ? (
                    <>
                      {matrix.colKeys.map((ck) => (
                        <th key={ck} className="px-4 py-3 text-right font-mono">
                          {ck}
                        </th>
                      ))}
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3 text-right">% Share</th>
                    </>
                  ) : (
                    <>
                      {matrix.measures.map((m) => (
                        <th key={m} className="px-4 py-3 text-right">
                          {OLAP_MEASURES.find((x) => x.id === m)?.shortLabel ?? m}
                        </th>
                      ))}
                      <th className="px-4 py-3 text-right">% Share</th>
                      <th className="px-4 py-3 text-right">Running</th>
                      {config.compare && <th className="px-4 py-3 text-right">{config.compare}</th>}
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

                  return (
                    <tr
                      key={r.rowKey}
                      className={`border-t border-white/[0.05] text-[12.5px] transition-colors hover:bg-white/[0.03] ${
                        r.isSubtotal ? "bg-white/[0.035] font-semibold text-[#f5a524]" : "text-[#f4f7fb]"
                      }`}
                    >
                      {r.labels.map((lbl, idx) => (
                        <td
                          key={idx}
                          className={`px-4 py-2.5 ${
                            idx === 0 ? "sticky left-0 z-10 bg-[#060c18]/95 font-medium" : "text-[#91a0b7]"
                          }`}
                        >
                          {idx === 0 ? (
                            <div className="flex items-center gap-1.5">
                              {isMultiRow && r.isSubtotal && (
                                <button
                                  type="button"
                                  onClick={() => toggleCollapseGroup(groupKey)}
                                  className="cursor-pointer font-mono text-[11px] text-[#f5a524]"
                                  aria-label={`Toggle ${groupKey}`}
                                >
                                  {collapsedGroups.has(groupKey) ? "▸" : "▾"}
                                </button>
                              )}
                              {canDrillFirstRow && !r.isSubtotal ? (
                                <button
                                  type="button"
                                  onClick={() => handleDrillDown(lbl)}
                                  className="cursor-pointer text-left hover:text-[#f5a524] hover:underline"
                                >
                                  {lbl}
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
                                className="px-4 py-2.5 text-right font-mono tabular-nums"
                              >
                                {formatOlapMeasure(matrix.primaryMeasure, val)}
                              </td>
                            );
                          })}
                          <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                            {formatOlapMeasure(matrix.primaryMeasure, r.metrics[matrix.primaryMeasure])}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-[#91a0b7] tabular-nums">
                            {r.pctOfTotal != null ? `${r.pctOfTotal}%` : "—"}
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
                                className="px-4 py-2.5 text-right font-mono tabular-nums"
                              >
                                {formatOlapMeasure(m, val)}
                              </td>
                            );
                          })}
                          <td className="px-4 py-2.5 text-right font-mono text-[#91a0b7] tabular-nums">
                            {r.pctOfTotal != null ? `${r.pctOfTotal}%` : "—"}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-[#91a0b7] tabular-nums">
                            {r.runningTotal != null
                              ? formatOlapMeasure(matrix.primaryMeasure, r.runningTotal)
                              : "—"}
                          </td>
                          {config.compare && (
                            <td
                              className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                                r.growthPct == null
                                  ? "text-[#607089]"
                                  : r.growthPct >= 0
                                  ? "text-[#32d583]"
                                  : "text-red-300"
                              }`}
                            >
                              {r.growthPct != null
                                ? `${r.growthPct >= 0 ? "+" : ""}${r.growthPct}%`
                                : "—"}
                            </td>
                          )}
                        </>
                      )}
                    </tr>
                  );
                })}

                {matrix.grandTotalRow && (
                  <tr className="sticky bottom-0 z-20 border-t-2 border-[#f5a524]/40 bg-[#0d1a2e] text-[12.5px] font-semibold text-[#f5a524]">
                    {matrix.grandTotalRow.labels.map((lbl, idx) => (
                      <td
                        key={idx}
                        className={`px-4 py-3 ${idx === 0 ? "sticky left-0 z-30 bg-[#0d1a2e]" : ""}`}
                      >
                        {lbl}
                      </td>
                    ))}
                    {matrix.colKeys.length > 0 ? (
                      <>
                        {matrix.colKeys.map((ck) => (
                          <td key={ck} className="px-4 py-3 text-right font-mono tabular-nums">
                            {formatOlapMeasure(matrix.primaryMeasure, matrix.colTotals[ck] ?? 0)}
                          </td>
                        ))}
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatOlapMeasure(
                            matrix.primaryMeasure,
                            matrix.grandTotalRow.metrics[matrix.primaryMeasure]
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">100%</td>
                      </>
                    ) : (
                      <>
                        {matrix.measures.map((m) => (
                          <td key={m} className="px-4 py-3 text-right font-mono tabular-nums">
                            {formatOlapMeasure(m, matrix.grandTotalRow?.metrics[m])}
                          </td>
                        ))}
                        <td className="px-4 py-3 text-right font-mono tabular-nums">100%</td>
                        <td className="px-4 py-3 text-right font-mono">—</td>
                        {config.compare && <td className="px-4 py-3 text-right font-mono">—</td>}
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
