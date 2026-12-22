"use client";

import { DoubleBezel } from "@/components/ui/DoubleBezel";
import {
  formatOlapMeasure,
  getOlapDimLabel,
  OLAP_MEASURES,
  type OlapCompareMode,
  type PivotMatrix,
} from "@/lib/olap-etl";

interface OlapPivotTableProps {
  matrix: PivotMatrix | null;
  activeAxisLabel: string;
  loading: boolean;
  heatmap: boolean;
  compare: OlapCompareMode | undefined;
  canDrillFirstRow: boolean;
  collapsedGroups: Set<string>;
  onToggleCollapseGroup: (groupLabel: string) => void;
  onDrillDown: (memberValue: string) => void;
}

export function OlapPivotTable({
  matrix,
  activeAxisLabel,
  loading,
  heatmap,
  compare,
  canDrillFirstRow,
  collapsedGroups,
  onToggleCollapseGroup,
  onDrillDown,
}: OlapPivotTableProps) {
  function getHeatmapStyle(val: number | null) {
    if (!heatmap || val === null || !matrix || matrix.maxCell <= matrix.minCell) return undefined;
    const ratio = Math.max(0, Math.min(1, (val - matrix.minCell) / (matrix.maxCell - matrix.minCell)));
    return { backgroundColor: `rgba(245, 165, 36, ${(0.05 + ratio * 0.28).toFixed(3)})` };
  }

  return (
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
                Updating…
              </span>
            )}
          </div>
          <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#f4f7fb]">
            Sales Summary Table
          </h2>
        </div>

        {heatmap && (
          <div className="flex items-center gap-2 rounded-full bg-[#060c18] px-3 py-1.5 text-[10px] text-[#91a0b7] ring-1 ring-white/[0.07]">
            <span>Color Scale</span>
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
        {!matrix || matrix.rows.length === 0 ? (
          <p className="px-4 py-14 text-center text-[13px] text-[#607089]">
            No sales match your current filters.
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
                    {getOlapDimLabel(dim)}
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
                    <th className="px-4 py-3.5 text-right">Share %</th>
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
                    <th className="px-4 py-3.5 text-right">Share %</th>
                    <th className="px-4 py-3.5 text-right">Running Total</th>
                    {compare && (
                      <th className="px-4 py-3.5 text-right">
                        {compare === "MoM"
                          ? "Monthly %"
                          : compare === "QoQ"
                          ? "Quarterly %"
                          : "Yearly %"}
                      </th>
                    )}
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
                            {isMultiRow && r.isSubtotal && groupKey !== "Subtotal" && (
                              <button
                                type="button"
                                onClick={() => onToggleCollapseGroup(groupKey)}
                                className="flex size-5 cursor-pointer items-center justify-center rounded-full bg-[#2e200f] font-mono text-[10px] text-[#f5a524] ring-1 ring-[#f5a524]/30"
                                aria-label={`Toggle ${groupKey}`}
                              >
                                {collapsedGroups.has(groupKey) ? "▸" : "▾"}
                              </button>
                            )}
                            {canDrillFirstRow && !r.isSubtotal ? (
                              <button
                                type="button"
                                onClick={() => onDrillDown(lbl)}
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
                        {compare && (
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
                          {formatOlapMeasure(matrix.primaryMeasure, matrix.colTotals[ck] ?? null)}
                        </td>
                      ))}
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                        {formatOlapMeasure(
                          matrix.primaryMeasure,
                          matrix.grandTotalRow.metrics[matrix.primaryMeasure]
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                        {matrix.grandTotalRow.pctOfTotal != null
                          ? `${matrix.grandTotalRow.pctOfTotal}%`
                          : "—"}
                      </td>
                    </>
                  ) : (
                    <>
                      {matrix.measures.map((m) => (
                        <td key={m} className="px-4 py-3.5 text-right font-mono tabular-nums">
                          {formatOlapMeasure(m, matrix.grandTotalRow?.metrics[m])}
                        </td>
                      ))}
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                        {matrix.grandTotalRow.pctOfTotal != null
                          ? `${matrix.grandTotalRow.pctOfTotal}%`
                          : "—"}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono">—</td>
                      {compare && <td className="px-4 py-3.5 text-right font-mono">—</td>}
                    </>
                  )}
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </DoubleBezel>
  );
}
