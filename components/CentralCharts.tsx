"use client";

import { useState } from "react";
import type { OrgContributionSlice } from "@/lib/dashboard-analytics";
import type { ToyotaMonthlyPoint } from "@/lib/toyota-metrics";
import { formatPhp, formatRevenueCompact } from "@/lib/types";

interface RevenueOverTimeChartProps {
  series: ToyotaMonthlyPoint[];
  scopedOrgName: string | null;
}

export function RevenueOverTimeChart({ series, scopedOrgName }: RevenueOverTimeChartProps) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  if (series.length === 0) {
    return (
      <div className="flex min-h-[220px] flex-col items-center justify-center rounded-[14px] bg-[#060c18] px-5 py-8 text-center ring-1 ring-white/[0.06]">
        <p className="text-[13px] font-medium text-[#f4f7fb]">
          {scopedOrgName
            ? `No monthly trend series for ${scopedOrgName}`
            : "Toyota live monthly trend unavailable"}
        </p>
        <p className="mt-1.5 max-w-[380px] text-[11.5px] leading-relaxed text-[#607089]">
          {scopedOrgName
            ? "Dated monthly transaction points stream live from Toyota Dealership. Switch to All organizations or Toyota Dealership to inspect monthly sales velocity."
            : "Toyota Dealership live telemetry is offline or has no completed dated sales yet. Click Refresh to reconnect."}
        </p>
      </div>
    );
  }

  const width = 640;
  const height = 215;
  const padLeft = 64;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 30;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const maxRev = Math.max(1, ...series.map((p) => p.revenue));
  const points = series.map((pt, idx) => {
    const x =
      series.length === 1
        ? padLeft + innerW / 2
        : padLeft + (idx / (series.length - 1)) * innerW;
    const y = padTop + innerH - (pt.revenue / maxRev) * innerH;
    return { ...pt, x, y };
  });

  const lineCoords = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const baselineY = padTop + innerH;
  const areaPath = `M ${points[0].x.toFixed(1)},${baselineY} L ${points
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" L ")} L ${points[points.length - 1].x.toFixed(1)},${baselineY} Z`;

  const gridFractions = [0, 0.25, 0.5, 0.75, 1];
  const labelStep = Math.max(1, Math.ceil(points.length / 6));
  const inspected =
    activeIdx !== null && points[activeIdx] ? points[activeIdx] : points[points.length - 1];

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-[14px] bg-[#060c18] p-3 ring-1 ring-white/[0.06] sm:p-4">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto max-h-[225px] w-full overflow-visible select-none"
          role="img"
          aria-label="Monthly revenue line chart"
        >
          <defs>
            <linearGradient id="centralRevFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f5a524" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#f5a524" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {gridFractions.map((frac) => {
            const y = padTop + innerH * (1 - frac);
            const valCents = Math.round(maxRev * frac * 100);
            return (
              <g key={frac}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="rgba(255,255,255,0.07)"
                  strokeDasharray="3 4"
                />
                <text
                  x={padLeft - 10}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#607089"
                  fontSize="10.5"
                  fontFamily="var(--font-geist-mono), monospace"
                >
                  {frac === 0 ? "₱0" : formatRevenueCompact(valCents)}
                </text>
              </g>
            );
          })}

          {points.length > 1 && (
            <>
              <path d={areaPath} fill="url(#centralRevFill)" />
              <polyline
                fill="none"
                stroke="#f5a524"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={lineCoords}
              />
            </>
          )}

          {points.map((pt, idx) => {
            const isSelected = inspected.month === pt.month;
            const showXLabel =
              idx === 0 || idx === points.length - 1 || idx % labelStep === 0;
            return (
              <g key={pt.month}>
                {showXLabel && (
                  <text
                    x={pt.x}
                    y={height - 6}
                    textAnchor="middle"
                    fill={isSelected ? "#f4f7fb" : "#607089"}
                    fontSize="10.5"
                    fontFamily="var(--font-geist-mono), monospace"
                  >
                    {pt.label}
                  </text>
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? 5.5 : 3.5}
                  fill={isSelected ? "#f5a524" : "#32d583"}
                  stroke="#060c18"
                  strokeWidth="2"
                  className="cursor-pointer transition-all duration-200 focus:outline-none"
                  tabIndex={0}
                  aria-label={`${pt.label}: ${formatPhp(pt.revenue)}, ${pt.deals} deals`}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onFocus={() => setActiveIdx(idx)}
                  onClick={() => setActiveIdx(idx)}
                />
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11.5px] text-[#91a0b7]">
        <span>Hover or tap a point to inspect monthly revenue</span>
        <span className="font-mono text-[#f4f7fb]">
          {inspected.label} • <span className="text-[#f5a524]">{formatPhp(inspected.revenue)}</span>{" "}
          ({inspected.deals} {inspected.deals === 1 ? "deal" : "deals"})
        </span>
      </div>
    </div>
  );
}

interface OrgContributionDonutProps {
  slices: OrgContributionSlice[];
  totalRevenueCents: number;
  selectedSlug: string;
  onSelectSlug: (slug: string) => void;
}

export function OrgContributionDonut({
  slices,
  totalRevenueCents,
  selectedSlug,
  onSelectSlug,
}: OrgContributionDonutProps) {
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const totalAllCents = Math.max(
    1,
    slices.reduce((sum, s) => sum + s.revenueCents, 0)
  );

  const segments = slices.reduce<
    Array<OrgContributionSlice & { dash: number; offset: number }>
  >((acc, slice) => {
    const prevUsed = acc.reduce((sum, item) => sum + item.dash, 0);
    const ratio = slice.revenueCents / totalAllCents;
    const dash = ratio * circumference;
    acc.push({ ...slice, dash, offset: prevUsed });
    return acc;
  }, []);

  const activeSlice =
    selectedSlug === "ALL" ? null : slices.find((s) => s.slug === selectedSlug) ?? null;

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative flex size-[152px] items-center justify-center xl:size-[164px]">
        <svg viewBox="0 0 176 176" className="size-full -rotate-90" role="img" aria-label="Revenue share by organization">
          <circle
            cx="88"
            cy="88"
            r={radius}
            fill="none"
            stroke="#132138"
            strokeWidth="22"
          />
          {segments.map((seg) => {
            if (seg.dash <= 0) return null;
            const dimmed = selectedSlug !== "ALL" && selectedSlug !== seg.slug;
            return (
              <circle
                key={seg.id}
                cx="88"
                cy="88"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={selectedSlug === seg.slug ? "24" : "22"}
                strokeDasharray={`${Math.max(2, seg.dash - 2)} ${circumference}`}
                strokeDashoffset={-seg.offset}
                className={`cursor-pointer transition-all duration-300 ${
                  dimmed ? "opacity-30 hover:opacity-65" : "opacity-100"
                }`}
                onClick={() =>
                  onSelectSlug(selectedSlug === seg.slug ? "ALL" : seg.slug)
                }
              />
            );
          })}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <span className="font-mono text-[17px] font-semibold tabular-nums text-[#f4f7fb]">
            {formatRevenueCompact(activeSlice ? activeSlice.revenueCents : totalRevenueCents)}
          </span>
          <span className="mt-0.5 text-[10px] font-medium text-[#91a0b7]">
            {activeSlice ? `${activeSlice.pct}% share` : "Total revenue"}
          </span>
        </div>
      </div>

      <div className="flex w-full flex-col gap-2">
        {slices.map((slice) => {
          const isSelected = selectedSlug === slice.slug;
          return (
            <button
              key={slice.id}
              type="button"
              onClick={() => onSelectSlug(isSelected ? "ALL" : slice.slug)}
              className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-[12px] px-3 py-2 text-left transition-all duration-200 ring-1 ${
                isSelected
                  ? "bg-[#2e200f] ring-[#f5a524]/45"
                  : "bg-white/[0.02] ring-white/[0.05] hover:bg-white/[0.05]"
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="truncate text-[12px] font-medium text-[#f4f7fb]">
                  {slice.name}
                </span>
              </div>
              <span className="shrink-0 font-mono text-[11.5px] font-semibold tabular-nums text-[#91a0b7]">
                {slice.pct.toFixed(1)}%
              </span>
            </button>
          );
        })}

        {selectedSlug !== "ALL" && (
          <button
            type="button"
            onClick={() => onSelectSlug("ALL")}
            className="mt-1 cursor-pointer self-end rounded-full bg-white/[0.05] px-3 py-1 text-[10.5px] font-medium text-[#f5a524] ring-1 ring-[#f5a524]/25 transition-colors hover:bg-white/[0.09]"
          >
            Clear selection
          </button>
        )}
      </div>
    </div>
  );
}
