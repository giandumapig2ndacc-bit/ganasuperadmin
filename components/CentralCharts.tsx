"use client";

import { useState } from "react";
import type { OrgContributionSlice } from "@/lib/dashboard-analytics";
import type { ToyotaMonthlyPoint } from "@/lib/toyota-metrics";
import { formatPhp, formatRevenueCompact } from "@/lib/types";

interface RevenueOverTimeChartProps {
  series: ToyotaMonthlyPoint[];
  scopedOrgName: string | null;
  unitWord?: "order" | "sale";
}

function roundedTopBarPath(x: number, y: number, w: number, h: number, r: number): string {
  if (h <= 0 || w <= 0) return "";
  const radius = Math.min(r, w / 2, h);
  const bottom = y + h;
  return [
    `M ${x},${bottom}`,
    `L ${x},${y + radius}`,
    `Q ${x},${y} ${x + radius},${y}`,
    `L ${x + w - radius},${y}`,
    `Q ${x + w},${y} ${x + w},${y + radius}`,
    `L ${x + w},${bottom}`,
    "Z",
  ].join(" ");
}

export function RevenueOverTimeChart({
  series,
  scopedOrgName,
  unitWord = "order",
}: RevenueOverTimeChartProps) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  if (series.length === 0) {
    return (
      <div className="flex min-h-[220px] flex-col items-center justify-center rounded-[14px] bg-[#060c18] px-5 py-8 text-center ring-1 ring-white/[0.06]">
        <p className="text-[13px] font-medium text-[#f4f7fb]">
          {scopedOrgName
            ? `No monthly trend series for ${scopedOrgName}`
            : "Live monthly trend unavailable"}
        </p>
        <p className="mt-1.5 max-w-[380px] text-[11.5px] leading-relaxed text-[#607089]">
          {scopedOrgName
            ? "Dated monthly transaction points stream live from The Hungry Moon, Hardware Services, and Toyota Dealership. Switch to All organizations or any live tenant to inspect monthly velocity."
            : "Live telemetry is offline or has no completed dated sales yet. Click Refresh to reconnect."}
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
  const baselineY = padTop + innerH;

  const maxRev = Math.max(1, ...series.map((p) => p.revenue));
  const slotW = innerW / series.length;
  const barW = Math.min(38, Math.max(6, slotW * 0.58));
  const cornerRadius = Math.min(6, barW / 2);

  const bars = series.map((pt, idx) => {
    const slotX = padLeft + idx * slotW;
    const barX = slotX + (slotW - barW) / 2;
    const barH = pt.revenue > 0 ? Math.max(4, (pt.revenue / maxRev) * innerH) : 0;
    const barY = baselineY - barH;
    return { ...pt, slotX, barX, barY, barH, centerX: slotX + slotW / 2 };
  });

  const gridFractions = [0, 0.25, 0.5, 0.75, 1];
  const labelStep = Math.max(1, Math.ceil(bars.length / 6));
  const inspected =
    activeIdx !== null && bars[activeIdx] ? bars[activeIdx] : bars[bars.length - 1];

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-[14px] bg-[#060c18] p-3 ring-1 ring-white/[0.06] sm:p-4">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto max-h-[225px] w-full overflow-visible select-none"
          role="img"
          aria-label="Monthly revenue bar chart"
        >
          <defs>
            <linearGradient id="centralBarDefault" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f5a524" stopOpacity="0.78" />
              <stop offset="100%" stopColor="#f5a524" stopOpacity="0.24" />
            </linearGradient>
            <linearGradient id="centralBarActive" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f7b140" stopOpacity="1" />
              <stop offset="100%" stopColor="#f5a524" stopOpacity="0.65" />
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
                  stroke={frac === 0 ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.07)"}
                  strokeDasharray={frac === 0 ? undefined : "3 4"}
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

          {bars.map((bar, idx) => {
            const isSelected = inspected.month === bar.month;
            const showXLabel =
              idx === 0 ||
              idx === bars.length - 1 ||
              (idx % labelStep === 0 && bars.length - 1 - idx >= Math.ceil(labelStep / 2));
            return (
              <g key={bar.month}>
                {isSelected && (
                  <rect
                    x={bar.slotX + 2}
                    y={padTop}
                    width={Math.max(4, slotW - 4)}
                    height={innerH}
                    rx={6}
                    fill="rgba(245,165,36,0.06)"
                  />
                )}
                {bar.barH > 0 && (
                  <path
                    d={roundedTopBarPath(bar.barX, bar.barY, barW, bar.barH, cornerRadius)}
                    fill={isSelected ? "url(#centralBarActive)" : "url(#centralBarDefault)"}
                    className="transition-opacity duration-200"
                  />
                )}
                {showXLabel && (
                  <text
                    x={bar.centerX}
                    y={height - 6}
                    textAnchor="middle"
                    fill={isSelected ? "#f4f7fb" : "#607089"}
                    fontSize="10.5"
                    fontFamily="var(--font-geist-mono), monospace"
                  >
                    {bar.label}
                  </text>
                )}
                <rect
                  x={bar.slotX}
                  y={padTop}
                  width={slotW}
                  height={innerH}
                  fill="transparent"
                  className="cursor-pointer focus:outline-none"
                  role="button"
                  tabIndex={0}
                  aria-label={`${bar.label}: ${formatPhp(bar.revenue)}, ${bar.deals.toLocaleString("en-US")} ${bar.deals === 1 ? unitWord : `${unitWord}s`}`}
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
        <span>Hover or tap a bar to inspect monthly revenue</span>
        <span className="font-mono text-[#f4f7fb]">
          {inspected.label} • <span className="text-[#f5a524]">{formatPhp(inspected.revenue)}</span>{" "}
          ({inspected.deals.toLocaleString("en-US")}{" "}
          {inspected.deals === 1 ? unitWord : `${unitWord}s`})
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
