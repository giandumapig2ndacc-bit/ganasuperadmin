"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  formatOlapMeasure,
  OLAP_MEASURES,
  type OlapChartType,
  type PivotMatrix,
} from "@/lib/olap-etl";

const PALETTE = [
  "#f5a524",
  "#32d583",
  "#60a5fa",
  "#f97316",
  "#a78bfa",
  "#2dd4bf",
  "#fb7185",
  "#facc15",
];

interface OlapLinkedChartProps {
  matrix: PivotMatrix;
  chartType: OlapChartType;
  onChartTypeChange: (next: OlapChartType) => void;
  onDrillMember: (memberLabel: string) => void;
  canDrill: boolean;
  drillTargetLabel?: string;
}

interface CustomTooltipPayloadItem {
  name?: string | number;
  value?: number | string | readonly (number | string)[];
  color?: string;
  payload?: { fullName?: string };
}

function MachinedTooltip({
  active,
  payload,
  label,
  measureId,
  measureLabel,
  isCrossTab,
}: {
  active?: boolean;
  payload?: readonly CustomTooltipPayloadItem[];
  label?: string;
  measureId: PivotMatrix["primaryMeasure"];
  measureLabel: string;
  isCrossTab: boolean;
}) {
  if (!active || !payload?.length) return null;
  const title = payload[0]?.payload?.fullName ?? label;
  return (
    <div className="rounded-[16px] bg-white/[0.04] p-[3px] ring-1 ring-white/[0.12] backdrop-blur-xl">
      <div className="min-w-[170px] rounded-[13px] bg-[#0a1322]/95 px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
        {title && (
          <p className="mb-1.5 border-b border-white/[0.07] pb-1 text-[11px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
            {title}
          </p>
        )}
        <div className="flex flex-col gap-1">
          {payload.map((entry, idx) => (
            <div key={idx} className="flex items-center justify-between gap-4 text-[11.5px]">
              <span className="inline-flex items-center gap-1.5 text-[#91a0b7]">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: entry.color ?? PALETTE[idx % PALETTE.length] }}
                />
                <span className="truncate max-w-[120px]">
                  {isCrossTab ? String(entry.name ?? "") : measureLabel}
                </span>
              </span>
              <span className="font-mono font-semibold tabular-nums text-[#f4f7fb]">
                {formatOlapMeasure(
                  measureId,
                  entry.value == null ? null : Number(entry.value)
                )}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const ORDERED_TIME_DIMS = new Set(["year", "quarter", "month", "week", "day"]);

export function OlapLinkedChart({
  matrix,
  chartType,
  onChartTypeChange,
  onDrillMember,
  canDrill,
  drillTargetLabel,
}: OlapLinkedChartProps) {
  const allDetailRows = matrix.rows.filter((r) => !r.isSubtotal && !r.isGrandTotal);
  const measureMeta = OLAP_MEASURES.find((m) => m.id === matrix.primaryMeasure);
  const isCrossTab = matrix.colKeys.length > 0;
  const rowHasTimeAxis = matrix.rowDims.some((d) => ORDERED_TIME_DIMS.has(d));
  const colHasTimeAxis = matrix.colDims.some((d) => ORDERED_TIME_DIMS.has(d));

  // Keep null-metric rows (e.g. Toyota Gross Profit without cost prices) out of the chart instead of faking ₱0.
  const chartableRows = allDetailRows.filter((r) => r.metrics[matrix.primaryMeasure] !== null);
  const omittedNullCount = allDetailRows.length - chartableRows.length;

  // Show latest points on time axes (up to 60 on Line charts) so 2024-2026 data is never cut off.
  const maxPoints = rowHasTimeAxis && chartType === "line" ? 60 : 24;
  const detailRows = rowHasTimeAxis
    ? chartableRows.slice(-maxPoints)
    : chartableRows.slice(0, maxPoints);

  // Pick the latest 6 columns for time axes, or top 6 columns by total value for non-time axes.
  const seriesKeys = isCrossTab
    ? colHasTimeAxis
      ? matrix.colKeys.slice(-6)
      : [...matrix.colKeys]
          .sort((a, b) => (matrix.colTotals[b] ?? 0) - (matrix.colTotals[a] ?? 0))
          .slice(0, 6)
    : [matrix.primaryMeasure];

  const chartData = detailRows.map((row) => {
    const cleanLabels = row.labels.filter(Boolean);
    const fullName = cleanLabels.join(" · ") || "All";
    const axisLabel = cleanLabels.length > 1 ? cleanLabels[cleanLabels.length - 1] : fullName;
    const point: Record<string, string | number | null> = {
      name: axisLabel.length > 16 ? `${axisLabel.slice(0, 15)}…` : axisLabel,
      fullName,
      rawLabel: row.labels[0] ?? fullName,
      rowTotal: Number(row.metrics[matrix.primaryMeasure] ?? 0),
    };
    if (isCrossTab) {
      for (const ck of seriesKeys) {
        const cellVal = row.cells[ck];
        point[ck] = chartType === "line" ? (cellVal ?? null) : Number(cellVal ?? 0);
      }
    } else {
      point[matrix.primaryMeasure] = Number(row.metrics[matrix.primaryMeasure] ?? 0);
    }
    return point;
  });

  const formatAxis = (val: number) => {
    if (measureMeta?.format === "php") {
      if (Math.abs(val) >= 1_000_000) return `₱${(val / 1_000_000).toFixed(1)}M`;
      if (Math.abs(val) >= 1_000) return `₱${Math.round(val / 1_000)}K`;
      return `₱${Math.round(val)}`;
    }
    if (Math.abs(val) >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
    return String(Math.round(val));
  };

  const handlePointClick = (entry: { rawLabel?: string } | undefined) => {
    if (canDrill && entry?.rawLabel) {
      onDrillMember(entry.rawLabel);
    }
  };

  const renderTooltip = (props: {
    active?: boolean;
    payload?: readonly CustomTooltipPayloadItem[];
    label?: string | number;
  }) => (
    <MachinedTooltip
      active={props.active}
      payload={props.payload ? [...props.payload] : undefined}
      label={props.label != null ? String(props.label) : undefined}
      measureId={matrix.primaryMeasure}
      measureLabel={measureMeta?.label ?? matrix.primaryMeasure}
      isCrossTab={isCrossTab}
    />
  );

  return (
    <div className="flex h-full flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#0f2f25] px-2.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#32d583] ring-1 ring-[#32d583]/25">
              Chart View
            </span>
            {canDrill && drillTargetLabel && (
              <span className="rounded-full bg-white/[0.04] px-2.5 py-0.5 text-[10.5px] text-[#91a0b7] ring-1 ring-white/[0.07]">
                {chartType === "line"
                  ? "Click a point to view by"
                  : chartType === "pie"
                  ? "Click a slice to view by"
                  : "Click a bar to view by"}{" "}
                {drillTargetLabel}
              </span>
            )}
            {omittedNullCount > 0 && (
              <span className="rounded-full bg-[#2e200f] px-2.5 py-0.5 text-[10.5px] text-[#f5a524] ring-1 ring-[#f5a524]/30">
                {matrix.primaryMeasure === "gross_margin_php"
                  ? `Cost data unavailable for ${omittedNullCount} ${omittedNullCount === 1 ? "row" : "rows"}`
                  : `${omittedNullCount} ${omittedNullCount === 1 ? "row" : "rows"} have no data`}
              </span>
            )}
          </div>
          <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#f4f7fb]">
            {measureMeta?.label ?? matrix.primaryMeasure}
          </h2>
        </div>

        <div className="flex items-center gap-1 rounded-full bg-[#060c18] p-1 ring-1 ring-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
          {(
            [
              ["bar", "Bar"],
              ["line", "Line"],
              ["stacked", "Stacked"],
              ["pie", "Donut"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onChartTypeChange(id)}
              className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[11px] font-medium transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.97] ${
                chartType === id
                  ? "bg-[#2e200f] font-semibold text-[#f5a524] ring-1 ring-[#f5a524]/35 shadow-[inset_0_1px_0_rgba(245,165,36,0.2)]"
                  : "text-[#91a0b7] hover:text-[#f4f7fb]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="flex min-h-[300px] flex-1 items-center justify-center rounded-[16px] bg-[#060c18] text-[12.5px] text-[#607089] ring-1 ring-white/[0.06]">
          No data matches your current filters.
        </div>
      ) : (
        <div className="relative min-h-[320px] flex-1 rounded-[16px] bg-[#060c18] p-4 ring-1 ring-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <ResponsiveContainer width="100%" height={320}>
            {chartType === "line" ? (
              <LineChart
                data={chartData}
                margin={{ top: 14, right: 18, left: 4, bottom: 10 }}
                onClick={(state) => {
                  const rawIdx = state?.activeTooltipIndex;
                  if (rawIdx == null || rawIdx === "") return;
                  const idx = Number(rawIdx);
                  if (Number.isInteger(idx) && chartData[idx]) {
                    handlePointClick(chartData[idx] as { rawLabel?: string });
                  }
                }}
                className={canDrill ? "cursor-pointer" : undefined}
              >
                <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.05)" strokeDasharray="3 4" />
                <XAxis
                  dataKey="name"
                  stroke="#607089"
                  tick={{ fill: "#91a0b7", fontSize: 11 }}
                  axisLine={{ stroke: "rgba(255,255,255,0.07)" }}
                  tickLine={false}
                />
                <YAxis
                  stroke="#607089"
                  tick={{ fill: "#91a0b7", fontSize: 11 }}
                  tickFormatter={formatAxis}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                />
                <Tooltip content={renderTooltip} cursor={{ stroke: "rgba(245,165,36,0.35)", strokeDasharray: "3 3" }} />
                {isCrossTab && <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />}
                {seriesKeys.map((key, idx) => (
                  <Line
                    key={key}
                    type="monotone"
                    dataKey={key}
                    stroke={PALETTE[idx % PALETTE.length]}
                    strokeWidth={2.4}
                    dot={{ r: 3.5, fill: "#060c18", strokeWidth: 2 }}
                    activeDot={{ r: 5.5, strokeWidth: 2, stroke: "#f4f7fb" }}
                  />
                ))}
              </LineChart>
            ) : chartType === "pie" ? (
              <PieChart>
                <Tooltip content={renderTooltip} />
                <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                <Pie
                  data={chartData.map((d) => ({
                    name: d.name,
                    fullName: d.fullName,
                    rawLabel: d.rawLabel,
                    value: Number(d.rowTotal ?? d[matrix.primaryMeasure] ?? 0),
                  }))}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="47%"
                  innerRadius={64}
                  outerRadius={106}
                  paddingAngle={2.5}
                  stroke="#060c18"
                  strokeWidth={2}
                  onClick={(entry) => handlePointClick(entry as { rawLabel?: string })}
                  className={canDrill ? "cursor-pointer" : undefined}
                >
                  {chartData.map((_, idx) => (
                    <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />
                  ))}
                </Pie>
              </PieChart>
            ) : (
              <BarChart
                data={chartData}
                margin={{ top: 14, right: 18, left: 4, bottom: 10 }}
                barCategoryGap="24%"
              >
                <defs>
                  {PALETTE.map((hex, idx) => (
                    <linearGradient key={hex} id={`olapBarGrad-${idx}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={hex} stopOpacity={0.95} />
                      <stop offset="100%" stopColor={hex} stopOpacity={0.28} />
                    </linearGradient>
                  ))}
                </defs>
                <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.05)" strokeDasharray="3 4" />
                <XAxis
                  dataKey="name"
                  stroke="#607089"
                  tick={{ fill: "#91a0b7", fontSize: 11 }}
                  axisLine={{ stroke: "rgba(255,255,255,0.07)" }}
                  tickLine={false}
                />
                <YAxis
                  stroke="#607089"
                  tick={{ fill: "#91a0b7", fontSize: 11 }}
                  tickFormatter={formatAxis}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                />
                <Tooltip content={renderTooltip} cursor={{ fill: "rgba(245,165,36,0.06)" }} />
                {isCrossTab && <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />}
                {seriesKeys.map((key, idx) => (
                  <Bar
                    key={key}
                    dataKey={key}
                    stackId={chartType === "stacked" ? "stack" : undefined}
                    fill={`url(#olapBarGrad-${idx % PALETTE.length})`}
                    stroke={PALETTE[idx % PALETTE.length]}
                    strokeOpacity={0.55}
                    strokeWidth={1}
                    radius={chartType === "stacked" ? [2, 2, 0, 0] : [8, 8, 2, 2]}
                    maxBarSize={56}
                    onClick={(entry) =>
                      handlePointClick((entry as { payload?: { rawLabel?: string } })?.payload)
                    }
                    className={canDrill ? "cursor-pointer" : undefined}
                  />
                ))}
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
