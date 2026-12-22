"use client";

import { useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
import {
  getOlapDimLabel,
  getValidCompareModes,
  OLAP_MEASURES,
  OLAP_PIVOT_COL_DIMS,
  type OlapCompareMode,
  type OlapDimId,
  type OlapFacets,
  type OlapMeasureId,
  type OlapQueryConfig,
  type OlapSavedView,
} from "@/lib/olap-etl";

type WorkbenchTab = "axes" | "filters" | "views";

const SLICE_FACETS: { dim: OlapDimId; label: string }[] = [
  { dim: "org_name", label: "Business" },
  { dim: "sector", label: "Industry" },
  { dim: "status_group", label: "Status" },
  { dim: "category", label: "Category" },
  { dim: "channel", label: "Channel" },
  { dim: "payment_method", label: "Payment" },
  { dim: "year", label: "Year" },
];

const DIM_GROUPS: { label: string; dims: OlapDimId[] }[] = [
  { label: "Time", dims: ["year", "quarter", "month", "week", "day", "weekday"] },
  { label: "Business & Product", dims: ["sector", "org_name", "category", "sub_group", "item_name"] },
  {
    label: "Customer & Order",
    dims: ["customer_segment", "customer_name", "channel", "payment_method", "status_group", "raw_status"],
  },
];

const STANDARD_TOP_N = [5, 10, 20, -5];

interface OlapWorkbenchProps {
  config: OlapQueryConfig;
  setConfig: Dispatch<SetStateAction<OlapQueryConfig>>;
  facets: OlapFacets;
  activeFilterCount: number;
  savedViews: OlapSavedView[];
  viewName: string;
  onViewNameChange: (val: string) => void;
  isPending: boolean;
  onToggleAxisDim: (axis: "row_dims" | "col_dims", id: OlapDimId) => void;
  onSwapAxes: () => void;
  onToggleMeasure: (id: OlapMeasureId) => void;
  onToggleFilterValue: (dim: OlapDimId, val: string) => void;
  onClearAllFilters: () => void;
  onSaveView: (e: FormEvent) => void;
  onApplyPreset: (preset: OlapQueryConfig, label: string) => void;
  onDeleteView: (viewId: string) => void;
}

export function OlapWorkbench({
  config,
  setConfig,
  facets,
  activeFilterCount,
  savedViews,
  viewName,
  onViewNameChange,
  isPending,
  onToggleAxisDim,
  onSwapAxes,
  onToggleMeasure,
  onToggleFilterValue,
  onClearAllFilters,
  onSaveView,
  onApplyPreset,
  onDeleteView,
}: OlapWorkbenchProps) {
  const [workbenchTab, setWorkbenchTab] = useState<WorkbenchTab>("axes");
  const [axisPicker, setAxisPicker] = useState<"row_dims" | "col_dims">("row_dims");
  const [activeFacetDim, setActiveFacetDim] = useState<OlapDimId>("org_name");

  const rawFacetValues = (facets[activeFacetDim as keyof OlapFacets] as string[] | undefined) ?? [];
  const activeFilterRaw = config.filters[activeFacetDim];
  const selectedFacetValues = Array.isArray(activeFilterRaw)
    ? activeFilterRaw
    : typeof activeFilterRaw === "string" && activeFilterRaw
    ? [activeFilterRaw]
    : [];
  const visibleFacetValues = Array.from(new Set([...rawFacetValues, ...selectedFacetValues]));
  const hasCustomTopN =
    typeof config.top_n === "number" && config.top_n !== 0 && !STANDARD_TOP_N.includes(config.top_n);
  const isCrossTab = config.col_dims.length > 0;
  const canSwap =
    isCrossTab && config.row_dims.every((d) => OLAP_PIVOT_COL_DIMS.includes(d));
  const validCompareModes = getValidCompareModes(config.row_dims, config.col_dims);
  const compareDisabled = validCompareModes.length === 0;
  const effectiveCompare =
    config.compare && validCompareModes.includes(config.compare) ? config.compare : "";

  return (
    <DoubleBezel
      style={{ animationDelay: "230ms" }}
      className="animate-reveal min-w-0 xl:col-span-4"
      innerClassName="flex flex-col gap-4 p-5"
    >
      <div className="grid grid-cols-3 gap-1 rounded-full bg-[#060c18] p-1 ring-1 ring-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
        {(
          [
            ["axes", "Layout"],
            ["filters", `Filters${activeFilterCount ? ` (${activeFilterCount})` : ""}`],
            ["views", `Saved${savedViews.length ? ` (${savedViews.length})` : ""}`],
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
                  Group by ({config.row_dims.length})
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
                  Columns ({config.col_dims.length})
                </button>
              </div>
              <button
                type="button"
                onClick={onSwapAxes}
                disabled={!canSwap}
                title={
                  !isCrossTab
                    ? "Add a Column field to swap axes"
                    : !canSwap
                    ? "Cannot move high-detail fields (Day, Week, Product, Customer) into Columns"
                    : "Swap Group by and Columns"
                }
                className="cursor-pointer rounded-full bg-white/[0.05] px-2.5 py-0.5 text-[10.5px] font-medium text-[#f4f7fb] ring-1 ring-white/[0.08] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:ring-[#f5a524]/40 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-35"
              >
                Swap ↔
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {config.row_dims.map((id) => (
                <button
                  key={`sel-r-${id}`}
                  type="button"
                  onClick={() => onToggleAxisDim("row_dims", id)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#2e200f] px-2.5 py-0.5 text-[11px] font-medium text-[#f5a524] ring-1 ring-[#f5a524]/35"
                >
                  <span>{getOlapDimLabel(id)}</span>
                  {config.row_dims.length > 1 && <span className="text-[9px] opacity-70">✕</span>}
                </button>
              ))}
              {config.col_dims.map((id) => (
                <button
                  key={`sel-c-${id}`}
                  type="button"
                  onClick={() => onToggleAxisDim("col_dims", id)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#0f2f25] px-2.5 py-0.5 text-[11px] font-medium text-[#32d583] ring-1 ring-[#32d583]/35"
                >
                  <span>{getOlapDimLabel(id)}</span>
                  <span className="text-[9px] opacity-70">✕</span>
                </button>
              ))}
            </div>

            <div className="mt-1 flex max-h-[145px] flex-col gap-2 overflow-y-auto border-t border-white/[0.06] pt-2 pr-1 [scrollbar-color:rgba(255,255,255,0.14)_transparent] [scrollbar-width:thin]">
              {DIM_GROUPS.map((grp) => {
                const list =
                  axisPicker === "col_dims"
                    ? grp.dims.filter((d) => OLAP_PIVOT_COL_DIMS.includes(d))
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
                            onClick={() => onToggleAxisDim(axisPicker, id)}
                            className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[10.5px] ring-1 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                              active
                                ? axisPicker === "col_dims"
                                  ? "bg-[#0f2f25] font-semibold text-[#32d583] ring-[#32d583]/40"
                                  : "bg-[#2e200f] font-semibold text-[#f5a524] ring-[#f5a524]/40"
                                : "bg-white/[0.025] text-[#91a0b7] ring-white/[0.07] hover:text-[#f4f7fb]"
                            }`}
                          >
                            {getOlapDimLabel(id)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#91a0b7]">
              Metrics <span className="text-[#607089]">(first drives chart)</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {OLAP_MEASURES.map((m) => {
                const idx = config.measures.indexOf(m.id);
                const active = idx >= 0;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onToggleMeasure(m.id)}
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

          <div className="mt-auto grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-3">
            <select
              id="olap-compare-mode"
              name="olap_compare_mode"
              aria-label="Growth comparison"
              disabled={compareDisabled}
              title={
                isCrossTab
                  ? "Clear Columns to view Growth %"
                  : compareDisabled
                  ? "Select a Time field (Year, Quarter, Month, Week, or Day) to view Growth %"
                  : "Compare against prior period"
              }
              value={effectiveCompare}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, compare: e.target.value as OlapCompareMode }))
              }
              className="h-[34px] min-w-0 cursor-pointer rounded-full bg-[#060c18] px-2.5 text-[11px] text-[#f4f7fb] ring-1 ring-white/[0.1] [color-scheme:dark] focus:ring-[#f5a524]/50 focus:outline-none disabled:cursor-not-allowed disabled:opacity-45"
            >
              <option value="">
                {isCrossTab
                  ? "Growth: Clear cols"
                  : compareDisabled
                  ? "Growth: Pick time"
                  : "Growth: Off"}
              </option>
              <option value="MoM" disabled={!validCompareModes.includes("MoM")}>
                Growth: Monthly %
              </option>
              <option value="QoQ" disabled={!validCompareModes.includes("QoQ")}>
                Growth: Quarterly %
              </option>
              <option value="YoY" disabled={!validCompareModes.includes("YoY")}>
                Growth: Yearly %
              </option>
            </select>

            <select
              id="olap-top-n"
              name="olap_top_n"
              aria-label="Show top or lowest rows"
              value={config.top_n ?? ""}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  top_n: e.target.value ? Number(e.target.value) : null,
                }))
              }
              className="h-[34px] min-w-0 cursor-pointer rounded-full bg-[#060c18] px-2.5 text-[11px] text-[#f4f7fb] ring-1 ring-white/[0.1] [color-scheme:dark] focus:ring-[#f5a524]/50 focus:outline-none"
            >
              <option value="">Show: All</option>
              {hasCustomTopN && (
                <option value={String(config.top_n)}>
                  {config.top_n! > 0 ? `Top ${config.top_n}` : `Lowest ${Math.abs(config.top_n!)}`}
                </option>
              )}
              <option value="5">Top 5</option>
              <option value="10">Top 10</option>
              <option value="20">Top 20</option>
              <option value="-5">Lowest 5</option>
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
              {config.mode === "cube" ? "Totals: All" : "Totals: Summary"}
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
              Color Scale: {config.heatmap ? "ON" : "OFF"}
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
              <p className="text-[11.5px] text-[#607089]">No filter options available.</p>
            ) : (
              visibleFacetValues.slice(0, 32).map((val) => {
                const curr = config.filters[activeFacetDim];
                const selected = Array.isArray(curr) ? curr.includes(val) : curr === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onToggleFilterValue(activeFacetDim, val)}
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

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={onClearAllFilters}
              className="mt-auto cursor-pointer rounded-full bg-red-500/10 py-1.5 text-[11.5px] font-semibold text-red-300 ring-1 ring-red-500/25 transition-colors hover:bg-red-500/15"
            >
              Clear all filters ({activeFilterCount})
            </button>
          )}
        </div>
      )}

      {workbenchTab === "views" && (
        <div className="flex flex-1 flex-col gap-3">
          <form onSubmit={onSaveView} className="flex gap-2">
            <input
              id="olap-saved-view-name"
              name="olap_saved_view_name"
              value={viewName}
              onChange={(e) => onViewNameChange(e.target.value)}
              maxLength={80}
              placeholder="Name this report..."
              aria-label="Saved report name"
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
                No saved reports yet. Choose your layout and filters, then save it for one-click
                access.
              </p>
            ) : (
              savedViews.map((v) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between gap-2 rounded-[13px] bg-[#060c18] px-3.5 py-2.5 ring-1 ring-white/[0.07] transition-colors hover:ring-[#f5a524]/30"
                >
                  <button
                    type="button"
                    onClick={() => onApplyPreset(v.config, v.name)}
                    className="min-w-0 flex-1 cursor-pointer truncate text-left text-[12px] font-medium text-[#f4f7fb] hover:text-[#f5a524]"
                  >
                    {v.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteView(v.id)}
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
  );
}
