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

const PALETTE = ["#f5a524", "#32d583", "#60a5fa", "#f97316", "#a78bfa", "#2dd4bf", "#fb7185", "#facc15"];

interface OlapLinkedChartProps {
  matrix: PivotMatrix;
  chartType: OlapChartType;
  onChartTypeChange: (next: OlapChartType) => void;
  onDrillMember: (memberLabel: string) => void;
  canDrill: boolean;
}

export function OlapLinkedChart({
  matrix,
  chartType,
  onChartTypeChange,
  onDrillMember,
  canDrill,
}: OlapLinkedChartProps) {
  const detailRows = matrix.rows.filter((r) => !r.isSubtotal && !r.isGrandTotal).slice(0, 24);
  const measureMeta = OLAP_MEASURES.find((m) => m.id === matrix.primaryMeasure);
  const isCrossTab = matrix.colKeys.length > 0;
  const seriesKeys = isCrossTab ? matrix.colKeys.slice(0, 6) : [matrix.primaryMeasure];

  const chartData = detailRows.map((row) => {
    const label = row.labels.filter(Boolean).join(" · ") || "All";
    const point: Record<string, string | number> = {
      name: label.length > 22 ? `${label.slice(0, 21)}…` : label,
      rawLabel: row.labels[0] ?? label,
    };
    if (isCrossTab) {
      for (const ck of seriesKeys) {
        point[ck] = Number(row.cells[ck] ?? 0);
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

  const tooltipFormatter = (value: unknown, name: unknown) => [
    formatOlapMeasure(matrix.primaryMeasure, Number(value ?? 0)),
    isCrossTab ? String(name ?? "") : (measureMeta?.label ?? String(name ?? "")),
  ];

  const handlePointClick = (entry: { rawLabel?: string } | undefined) => {
    if (canDrill && entry?.rawLabel) {
      onDrillMember(entry.rawLabel);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#32d583]">
            Linked visualization
          </p>
          <h2 className="text-[15px] font-semibold text-[#f4f7fb]">
            {measureMeta?.label ?? matrix.primaryMeasure}
            {canDrill && (
              <span className="ml-2 text-[11px] font-normal text-[#91a0b7]">
                · Click a bar or slice to drill down
              </span>
            )}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-full bg-[#060c18] p-1 ring-1 ring-white/[0.08]">
          {(
            [
              ["bar", "Bar"],
              ["line", "Line"],
              ["stacked", "Stacked"],
              ["pie", "Pie"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onChartTypeChange(id)}
              className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-medium transition-colors ${
                chartType === id
                  ? "bg-[#2e200f] text-[#f5a524] ring-1 ring-[#f5a524]/35"
                  : "text-[#91a0b7] hover:text-[#f4f7fb]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="flex h-[260px] items-center justify-center rounded-[14px] bg-[#060c18] text-[12.5px] text-[#607089] ring-1 ring-white/[0.06]">
          No chartable rows match the active slice &amp; dice filters.
        </div>
      ) : (
        <div className="h-[290px] w-full rounded-[14px] bg-[#060c18] p-3 ring-1 ring-white/[0.06]">
          <ResponsiveContainer width="100%" height="100%">
            {chartType === "line" ? (
              <LineChart data={chartData} margin={{ top: 10, right: 16, left: 6, bottom: 8 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="name" stroke="#91a0b7" fontSize={11} tickLine={false} />
                <YAxis stroke="#91a0b7" fontSize={11} tickFormatter={formatAxis} tickLine={false} width={66} />
                <Tooltip
                  formatter={tooltipFormatter}
                  contentStyle={{
                    backgroundColor: "#0a1322",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: 12,
                    fontSize: 12,
                    color: "#f4f7fb",
                  }}
                />
                {isCrossTab && <Legend wrapperStyle={{ fontSize: 11 }} />}
                {seriesKeys.map((key, idx) => (
                  <Line
                    key={key}
                    type="monotone"
                    dataKey={key}
                    stroke={PALETTE[idx % PALETTE.length]}
                    strokeWidth={2.2}
                    dot={{ r: 3.5 }}
                    activeDot={{ r: 5.5 }}
                  />
                ))}
              </LineChart>
            ) : chartType === "pie" ? (
              <PieChart>
                <Tooltip
                  formatter={tooltipFormatter}
                  contentStyle={{
                    backgroundColor: "#0a1322",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: 12,
                    fontSize: 12,
                    color: "#f4f7fb",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Pie
                  data={chartData.map((d) => ({
                    name: d.name,
                    rawLabel: d.rawLabel,
                    value: isCrossTab
                      ? seriesKeys.reduce((s, k) => s + Number(d[k] ?? 0), 0)
                      : Number(d[matrix.primaryMeasure] ?? 0),
                  }))}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={96}
                  paddingAngle={2}
                  onClick={(entry) => handlePointClick(entry as { rawLabel?: string })}
                  className={canDrill ? "cursor-pointer" : undefined}
                >
                  {chartData.map((_, idx) => (
                    <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />
                  ))}
                </Pie>
              </PieChart>
            ) : (
              <BarChart data={chartData} margin={{ top: 10, right: 16, left: 6, bottom: 8 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="name" stroke="#91a0b7" fontSize={11} tickLine={false} />
                <YAxis stroke="#91a0b7" fontSize={11} tickFormatter={formatAxis} tickLine={false} width={66} />
                <Tooltip
                  formatter={tooltipFormatter}
                  cursor={{ fill: "rgba(245,165,36,0.08)" }}
                  contentStyle={{
                    backgroundColor: "#0a1322",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: 12,
                    fontSize: 12,
                    color: "#f4f7fb",
                  }}
                />
                {isCrossTab && <Legend wrapperStyle={{ fontSize: 11 }} />}
                {seriesKeys.map((key, idx) => (
                  <Bar
                    key={key}
                    dataKey={key}
                    stackId={chartType === "stacked" ? "stack" : undefined}
                    fill={PALETTE[idx % PALETTE.length]}
                    radius={chartType === "stacked" ? [0, 0, 0, 0] : [6, 6, 0, 0]}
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
