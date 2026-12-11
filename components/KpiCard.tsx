import { DoubleBezel } from "@/components/ui/DoubleBezel";
import type { OrgKpi } from "@/lib/types";

const KPI_ICON_SRC: Record<string, string> = {
  "dollar-sign": "/icons/dollar-sign.svg",
  users: "/icons/users.svg",
  "check-circle": "/icons/check-circle.svg",
  "building-amber": "/icons/building-amber.svg",
  boxes: "/icons/boxes.svg",
  warehouse: "/icons/warehouse.svg",
  gauge: "/icons/gauge.svg",
  "shield-check": "/icons/shield-check.svg",
};

interface KpiCardProps {
  label: string;
  value: string;
  detail: string;
  icon: OrgKpi["icon"] | "dollar-sign" | "users" | "check-circle" | "building-amber";
  featured?: boolean;
  delayMs?: number;
  className?: string;
}

export function KpiCard({
  label,
  value,
  detail,
  icon,
  featured = false,
  delayMs = 0,
  className = "",
}: KpiCardProps) {
  const iconSrc = KPI_ICON_SRC[icon] ?? "/icons/boxes.svg";

  return (
    <DoubleBezel
      tone={featured ? "amber" : "default"}
      style={{ animationDelay: `${delayMs}ms` }}
      className={`animate-reveal transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-0.5 ${className}`}
      innerClassName={`flex flex-col justify-between gap-[14px] ${featured ? "p-[22px]" : "p-[18px]"}`}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#91a0b7]">
          {label}
        </p>
        <div className="flex size-[32px] shrink-0 items-center justify-center rounded-[10px] bg-[#2e200f] ring-1 ring-[#f5a524]/25">
          <img src={iconSrc} alt="" width={15} height={15} className="shrink-0" />
        </div>
      </div>

      <p
        className={`font-mono font-semibold tabular-nums tracking-[-0.03em] text-[#f4f7fb] ${
          featured ? "text-[34px] leading-none sm:text-[38px]" : "text-[26px] leading-tight"
        }`}
      >
        {value}
      </p>

      <div className="flex items-center gap-2">
        <span className="inline-flex items-center rounded-full bg-[#0f2f25] px-2.5 py-0.5 text-[11px] font-medium text-[#32d583] ring-1 ring-[#32d583]/20">
          {detail}
        </span>
      </div>
    </DoubleBezel>
  );
}
