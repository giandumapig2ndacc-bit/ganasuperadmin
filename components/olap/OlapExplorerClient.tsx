"use client";

import { useMemo, useState, useTransition } from "react";
import { deleteOlapViewAction, saveOlapViewAction } from "@/app/actions";
import { KpiCard } from "@/components/KpiCard";
import { OlapLinkedChart } from "@/components/olap/OlapLinkedChart";
import { OlapPivotTable } from "@/components/olap/OlapPivotTable";
import { OlapWorkbench } from "@/components/olap/OlapWorkbench";
import { useOlapQuery } from "@/components/olap/useOlapQuery";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
import { PillButton } from "@/components/ui/PillButton";
import { useToast } from "@/components/ui/ToastProvider";
import {
  aoaToCsv,
  aoaToExcelXml,
  buildPivotMatrix,
  formatOlapMeasure,
  getOlapDimLabel,
  getValidCompareModes,
  OLAP_DIMENSIONS,
  OLAP_PIVOT_COL_DIMS,
  pivotMatrixToAoa,
  reconcileStatusMeasures,
  type OlapCompareMode,
  type OlapDimId,
  type OlapMeasureId,
  type OlapQueryConfig,
  type OlapQueryResult,
  type OlapRefreshRun,
  type OlapSavedView,
} from "@/lib/olap-etl";
import { formatRevenueCompact } from "@/lib/types";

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

const SUBSIDIARY_LABELS: Record<string, string> = {
  "toyota-dealership": "Toyota",
  "hardware-services": "Iron Stock",
  "the-hungry-moon": "Hungry Moon",
};

const COMPARE_LABELS: Record<string, string> = {
  MoM: "Monthly",
  QoQ: "Quarterly",
  YoY: "Yearly",
};

const QUICK_PRESETS: { label: string; config: OlapQueryConfig }[] = [
  {
    label: "Business & Category",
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
    label: "Business by Year",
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
    label: "Monthly Growth",
    config: {
      measures: ["completed_revenue_php", "order_count", "avg_order_value_php"],
      row_dims: ["month"],
      col_dims: [],
      filters: { status_group: ["Completed"] },
      mode: "rollup",
      top_n: null,
      compare: "MoM",
      chartType: "line",
      heatmap: false,
    },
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
  const [isPending, startTransition] = useTransition();

  const matrix = useMemo(() => (result ? buildPivotMatrix(result) : null), [result]);
  const totals = result?.totals;

  const firstRowDim = config.row_dims[0];
  const firstRowMeta = OLAP_DIMENSIONS.find((d) => d.id === firstRowDim);
  const canDrillFirstRow = Boolean(firstRowMeta?.drillDownTo);
  const drillTargetLabel = OLAP_DIMENSIONS.find((d) => d.id === firstRowMeta?.drillDownTo)?.label;

  const lastGrowthPct = useMemo(() => {
    if (!config.compare || !result?.rows || config.col_dims.length > 0 || config.row_dims.length === 0) {
      return null;
    }
    const isPureTimeAxis = config.row_dims.every(
      (dimId) => OLAP_DIMENSIONS.find((d) => d.id === dimId)?.hierarchy === "time"
    );
    if (!isPureTimeAxis) return null;
    const withGrowth = result.rows.filter(
      (r) => !r.is_grand_total && !r.is_subtotal && r.growth_pct !== null && r.growth_pct !== undefined
    );
    const last = withGrowth[withGrowth.length - 1];
    return last ? Number(last.growth_pct) : null;
  }, [config.compare, config.col_dims, config.row_dims, result]);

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

  function sanitizeCompare(
    compare: OlapCompareMode | undefined,
    rowDims: OlapDimId[],
    colDims: OlapDimId[]
  ): OlapCompareMode {
    if (!compare) return "";
    return getValidCompareModes(rowDims, colDims).includes(compare) ? compare : "";
  }

  function promoteMeasure(measures: OlapMeasureId[], target: OlapMeasureId): OlapMeasureId[] {
    return [target, ...measures.filter((m) => m !== target)];
  }

  function toggleAxisDim(axis: "row_dims" | "col_dims", id: OlapDimId) {
    const other = axis === "row_dims" ? "col_dims" : "row_dims";
    const isAddingNew = !config[axis].includes(id) && !config[other].includes(id);
    if (isAddingNew && config.row_dims.length + config.col_dims.length >= 5) {
      pushToast("At most 5 total fields per report", "error");
      return;
    }
    if (axis === "row_dims") setDrillPath([]);
    setConfig((prev) => {
      const current = prev[axis];
      const has = current.includes(id);
      if (has) {
        if (axis === "row_dims" && current.length <= 1) return prev;
        const nextRowDims = axis === "row_dims" ? current.filter((d) => d !== id) : prev.row_dims;
        const nextColDims = axis === "col_dims" ? current.filter((d) => d !== id) : prev.col_dims;
        return {
          ...prev,
          row_dims: nextRowDims,
          col_dims: nextColDims,
          compare: sanitizeCompare(prev.compare, nextRowDims, nextColDims),
        };
      }
      // Never move the only remaining row dimension into columns; cross-tabs need at least one row axis.
      if (other === "row_dims" && prev.row_dims.length === 1 && prev.row_dims[0] === id) {
        return prev;
      }
      if (!prev[other].includes(id) && prev.row_dims.length + prev.col_dims.length >= 5) {
        return prev;
      }
      // When slicing by order status without a Completed-only filter, show All Sales so Pending/Cancelled aren't ₱0.
      const statusFilter = prev.filters.status_group;
      const isCompletedOnly =
        Array.isArray(statusFilter)
          ? statusFilter.length === 1 && statusFilter[0] === "Completed"
          : statusFilter === "Completed";
      const nextMeasures =
        (id === "status_group" || id === "raw_status") &&
        prev.measures[0] === "completed_revenue_php" &&
        !isCompletedOnly
          ? promoteMeasure(prev.measures, "revenue_php")
          : prev.measures;

      const nextRowDims =
        axis === "row_dims" ? [...current, id] : prev.row_dims.filter((d) => d !== id);
      const nextColDims =
        axis === "col_dims" ? [...current, id] : prev.col_dims.filter((d) => d !== id);

      return {
        ...prev,
        measures: nextMeasures,
        row_dims: nextRowDims,
        col_dims: nextColDims,
        compare: sanitizeCompare(prev.compare, nextRowDims, nextColDims),
      };
    });
  }

  function swapAxes() {
    if (
      config.col_dims.length === 0 ||
      !config.row_dims.every((d) => OLAP_PIVOT_COL_DIMS.includes(d))
    ) {
      return;
    }
    setDrillPath([]);
    setConfig((prev) => {
      const nextRowDims = prev.col_dims;
      const nextColDims = prev.row_dims;
      return {
        ...prev,
        row_dims: nextRowDims,
        col_dims: nextColDims,
        compare: sanitizeCompare(prev.compare, nextRowDims, nextColDims),
      };
    });
  }

  function toggleFilterValue(dim: OlapDimId, val: string) {
    const existing = config.filters[dim];
    const arr = Array.isArray(existing) ? existing : existing ? [existing] : [];
    const next = arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val];
    if (next.length === 0) {
      const drillIdx = drillPath.findIndex((s) => s.dim === dim);
      if (drillIdx >= 0) {
        handleRollUpTo(drillIdx - 1);
        return;
      }
    }
    setConfig((prev) => {
      const nextFilters = { ...prev.filters };
      if (next.length === 0) delete nextFilters[dim];
      else nextFilters[dim] = next;
      const nextMeasures =
        dim === "status_group"
          ? reconcileStatusMeasures(prev.measures, nextFilters.status_group)
          : prev.measures;
      return { ...prev, measures: nextMeasures, filters: nextFilters };
    });
  }

  function handleRollUpTo(index: number) {
    if (index < 0) {
      const rootDims = drillPath[0]?.prevRowDims ?? ["org_name"];
      const nextFilters = { ...config.filters };
      for (const step of drillPath) delete nextFilters[step.dim];
      setDrillPath([]);
      setConfig((prev) => ({
        ...prev,
        row_dims: rootDims,
        compare: sanitizeCompare(prev.compare, rootDims, prev.col_dims),
        measures: reconcileStatusMeasures(prev.measures, nextFilters.status_group),
        filters: nextFilters,
      }));
      return;
    }
    const targetStep = drillPath[index];
    const removed = drillPath.slice(index + 1);
    const nextFilters = { ...config.filters };
    for (const step of removed) delete nextFilters[step.dim];
    const nextDim = OLAP_DIMENSIONS.find((d) => d.id === targetStep.dim)?.drillDownTo ?? targetStep.dim;
    setDrillPath(drillPath.slice(0, index + 1));
    setConfig((prev) => ({
      ...prev,
      row_dims: [nextDim],
      compare: sanitizeCompare(prev.compare, [nextDim], prev.col_dims),
      measures: reconcileStatusMeasures(prev.measures, nextFilters.status_group),
      filters: nextFilters,
    }));
  }

  function removeFilterKey(key: string) {
    const drillIdx = drillPath.findIndex((s) => s.dim === key);
    if (drillIdx >= 0) {
      handleRollUpTo(drillIdx - 1);
      return;
    }
    setConfig((prev) => {
      const nextFilters = { ...prev.filters };
      delete nextFilters[key];
      const nextMeasures =
        key === "status_group"
          ? reconcileStatusMeasures(prev.measures, nextFilters.status_group)
          : prev.measures;
      return { ...prev, measures: nextMeasures, filters: nextFilters };
    });
  }

  function clearAllFilters() {
    const rootDims = drillPath[0]?.prevRowDims;
    setDrillPath([]);
    setConfig((prev) => {
      const nextRowDims = rootDims ?? prev.row_dims;
      return {
        ...prev,
        row_dims: nextRowDims,
        compare: sanitizeCompare(prev.compare, nextRowDims, prev.col_dims),
        measures: reconcileStatusMeasures(prev.measures, undefined),
        filters: {},
      };
    });
  }

  function applyPreset(preset: OlapQueryConfig, label: string) {
    setDrillPath([]);
    setCollapsedGroups(new Set());
    setConfig({
      ...preset,
      compare: sanitizeCompare(preset.compare, preset.row_dims, preset.col_dims),
    });
    pushToast(`Applied "${label}" view`);
  }

  function handleDrillDown(memberValue: string) {
    if (!firstRowDim || !firstRowMeta?.drillDownTo || !memberValue || memberValue === "Subtotal") {
      return;
    }
    const nextDim = firstRowMeta.drillDownTo;
    setDrillPath((prev) => [...prev, { dim: firstRowDim, value: memberValue, prevRowDims: config.row_dims }]);
    setConfig((prev) => {
      const nextRowDims = [nextDim, ...prev.row_dims.slice(1).filter((d) => d !== nextDim)];
      const nextColDims = prev.col_dims.filter((d) => d !== nextDim);
      const nextFilters = { ...prev.filters, [firstRowDim]: [memberValue] };
      return {
        ...prev,
        row_dims: nextRowDims,
        col_dims: nextColDims,
        compare: sanitizeCompare(prev.compare, nextRowDims, nextColDims),
        measures:
          firstRowDim === "status_group"
            ? reconcileStatusMeasures(prev.measures, nextFilters.status_group)
            : prev.measures,
        filters: nextFilters,
      };
    });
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
      pushToast(`Sales data refreshed (${(res.factRows ?? 0).toLocaleString("en-US")} records)`);
    } else {
      pushToast(res.error ?? "Could not refresh sales data", "error");
    }
  }

  function handleSaveView(e: React.FormEvent) {
    e.preventDefault();
    const clean = viewName.trim();
    if (!clean) return;
    startTransition(async () => {
      const res = await saveOlapViewAction(clean, config as unknown as Record<string, unknown>);
      if (!res.ok || !res.id) {
        pushToast(res.error ?? "Failed to save report", "error");
        return;
      }
      const now = new Date().toISOString();
      setSavedViews((prev) => [
        { id: res.id!, name: clean, config, created_at: now, updated_at: now },
        ...prev,
      ]);
      setViewName("");
      pushToast(`Saved report "${clean}"`);
    });
  }

  function handleDeleteView(viewId: string) {
    startTransition(async () => {
      const res = await deleteOlapViewAction(viewId);
      if (!res.ok) {
        pushToast(res.error ?? "Could not delete report", "error");
        return;
      }
      setSavedViews((prev) => prev.filter((v) => v.id !== viewId));
      pushToast("Saved report deleted");
    });
  }

  function handleExportCsv() {
    if (!matrix) return;
    const csv = aoaToCsv(pivotMatrixToAoa(matrix));
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gana-sales-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function handleExportExcel() {
    if (!matrix) return;
    const xml = aoaToExcelXml(pivotMatrixToAoa(matrix), "GANA Sales Report");
    const blob = new Blob([xml], { type: "application/vnd.ms-excel;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gana-sales-report-${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  const activeAxisLabel = [
    config.row_dims.map(getOlapDimLabel).join(" › "),
    config.col_dims.length > 0 ? `× ${config.col_dims.map(getOlapDimLabel).join(" · ")}` : null,
  ]
    .filter(Boolean)
    .join(" ");

  const completedRevTotal = Number(totals?.completed_revenue_php ?? 0);
  const grossRevTotal = Number(totals?.revenue_php ?? completedRevTotal);
  const orderCountTotal = Number(totals?.order_count ?? 0);
  const aovTotal = Number(totals?.avg_order_value_php ?? 0);
  const showNonCompletedRev = completedRevTotal === 0 && grossRevTotal > 0;
  const activeStatusFilter = config.filters.status_group;
  const activeStatusSingle = Array.isArray(activeStatusFilter)
    ? activeStatusFilter.length === 1
      ? activeStatusFilter[0]
      : null
    : activeStatusFilter ?? null;
  const headlineRevenueValue = showNonCompletedRev ? grossRevTotal : completedRevTotal;
  const headlineRevenueLabel = showNonCompletedRev
    ? activeStatusSingle === "Active Pipeline"
      ? "Pending sales"
      : activeStatusSingle === "Cancelled / Voided"
      ? "Cancelled / refunded"
      : "Total sales"
    : "Total revenue";
  const headlineAovValue =
    aovTotal === 0 && showNonCompletedRev && orderCountTotal > 0
      ? Math.round((grossRevTotal / orderCountTotal) * 100) / 100
      : aovTotal;

  const primaryIsRevenue =
    config.measures[0] === "completed_revenue_php" ||
    config.measures[0] === "revenue_php" ||
    config.measures[0] === "pipeline_revenue_php" ||
    config.measures[0] === "refund_or_void_php";
  const revenueGrowthPct = primaryIsRevenue ? lastGrowthPct : null;

  return (
    <>
      <header className="animate-reveal flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#2e200f] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f5a524] ring-1 ring-[#f5a524]/30">
              GANA Analytics
            </span>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.035] px-3 py-1 font-mono text-[10.5px] text-[#91a0b7] ring-1 ring-white/[0.08]">
              <span className="size-1.5 rounded-full bg-[#32d583]" />
              <span>{refreshedLabel}</span>
              {lastRun && (
                <span className="text-[#f4f7fb]">
                  · {lastRun.fact_rows.toLocaleString("en-US")} records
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
                    title={st?.error ?? `${label}: ${st?.rows ?? 0} synced records`}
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
              {refreshing ? "Refreshing..." : "Refresh Data"}
            </PillButton>
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <h1 className="text-[30px] font-semibold leading-[1.08] tracking-[-0.035em] text-[#f4f7fb] sm:text-[38px]">
              Sales Analytics
            </h1>
            <p className="max-w-[620px] text-[13.5px] text-[#91a0b7]">
              Compare revenue, orders, and products across Toyota, Iron Stock, and The Hungry Moon.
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

      {isEmptyCube && (
        <DoubleBezel
          tone="amber"
          className="animate-reveal"
          innerClassName="flex flex-wrap items-center justify-between gap-4 px-6 py-4"
        >
          <p className="text-[13px] text-[#f4f7fb]">
            Sales analytics is ready, but no records are loaded yet. Click{" "}
            <strong className="text-[#f5a524]">Load Sales Data</strong> to pull live transactions
            from all three businesses.
          </p>
          <PillButton onClick={handleRefreshCube} disabled={refreshing}>
            {refreshing ? "Loading data..." : "Load Sales Data"}
          </PillButton>
        </DoubleBezel>
      )}

      {error && (
        <DoubleBezel tone="amber" innerClassName="px-5 py-3 text-[12.5px] text-red-300">
          {error}
        </DoubleBezel>
      )}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          featured
          delayMs={50}
          label={headlineRevenueLabel}
          value={formatRevenueCompact(Math.round(headlineRevenueValue * 100))}
          detail={
            revenueGrowthPct !== null
              ? `${formatOlapMeasure("completed_revenue_php", headlineRevenueValue)} · ${revenueGrowthPct >= 0 ? "+" : ""}${revenueGrowthPct}% ${COMPARE_LABELS[config.compare ?? ""] ?? config.compare}`
              : activeFilterEntries.length > 0
              ? `${formatOlapMeasure("completed_revenue_php", headlineRevenueValue)} · ${activeFilterEntries.length} filter${activeFilterEntries.length === 1 ? "" : "s"}`
              : `${formatOlapMeasure("completed_revenue_php", headlineRevenueValue)} total`
          }
          icon="peso-sign"
        />
        <KpiCard
          delayMs={100}
          label="Total orders"
          value={formatOlapMeasure("order_count", orderCountTotal)}
          detail={`All sales ${formatOlapMeasure("revenue_php", grossRevTotal)}`}
          icon="check-circle"
        />
        <KpiCard
          delayMs={150}
          label="Items sold"
          value={formatOlapMeasure("quantity", Number(totals?.quantity ?? 0))}
          detail="Vehicles, products & dishes"
          icon="boxes"
        />
        <KpiCard
          delayMs={200}
          label="Average order"
          value={formatOlapMeasure("avg_order_value_php", headlineAovValue)}
          detail={
            config.compare && config.col_dims.length === 0
              ? `Growth: ${COMPARE_LABELS[config.compare] ?? config.compare}`
              : showNonCompletedRev
              ? "All sales / orders"
              : "Revenue / completed orders"
          }
          icon="gauge"
        />
      </section>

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
              Loading chart...
            </div>
          )}
        </DoubleBezel>

        <OlapWorkbench
          config={config}
          setConfig={setConfig}
          facets={facets}
          activeFilterCount={activeFilterEntries.length}
          savedViews={savedViews}
          viewName={viewName}
          onViewNameChange={setViewName}
          isPending={isPending}
          onToggleAxisDim={toggleAxisDim}
          onSwapAxes={swapAxes}
          onToggleMeasure={toggleMeasure}
          onToggleFilterValue={toggleFilterValue}
          onClearAllFilters={clearAllFilters}
          onSaveView={handleSaveView}
          onApplyPreset={applyPreset}
          onDeleteView={handleDeleteView}
        />
      </section>

      {(drillPath.length > 0 || activeFilterEntries.length > 0) && (
        <DoubleBezel innerClassName="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
            {drillPath.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-r border-white/[0.08] pr-2">
                <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#607089]">
                  Viewing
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

      <OlapPivotTable
        matrix={matrix}
        activeAxisLabel={activeAxisLabel}
        loading={loading}
        heatmap={Boolean(config.heatmap)}
        compare={config.compare}
        canDrillFirstRow={canDrillFirstRow}
        collapsedGroups={collapsedGroups}
        onToggleCollapseGroup={toggleCollapseGroup}
        onDrillDown={handleDrillDown}
      />
    </>
  );
}
