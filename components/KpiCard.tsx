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
      tone={featured ? "espresso" : "paper"}
      style={{ animationDelay: `${delayMs}ms` }}
      className={`animate-reveal transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-0.5 ${className}`}
      innerClassName={`flex flex-col justify-between gap-4 ${featured ? "p-6 sm:p-7" : "p-5"}`}
    >
      <div className="flex items-center justify-between gap-3">
        <p
          className={`text-[10px] font-medium uppercase tracking-[0.2em] ${
            featured ? "text-[#C9C1B4]" : "text-[#5F5950]"
          }`}
        >
          {label}
        </p>
        <div
          className={`flex size-[34px] shrink-0 items-center justify-center rounded-full ${
            featured
              ? "bg-white/[0.08] ring-1 ring-[#F5A524]/35"
              : "bg-[#161412] ring-1 ring-[#161412]/15"
          }`}
        >
          <img src={iconSrc} alt="" width={15} height={15} className="shrink-0" />
        </div>
      </div>

      <p
        className={`font-mono font-semibold tabular-nums tracking-[-0.03em] ${
          featured
            ? "text-[36px] leading-none text-[#F5F1E8] sm:text-[42px]"
            : "text-[28px] leading-tight text-[#161412]"
        }`}
      >
        {value}
      </p>

      <div className="flex items-center gap-2">
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
            featured
              ? "bg-[#1B6B52]/30 text-[#6EE7B7] ring-1 ring-[#6EE7B7]/25"
              : "bg-[#E7F3EE] text-[#1B6B52] ring-1 ring-[#1B6B52]/15"
          }`}
        >
          {detail}
        </span>
      </div>
    </DoubleBezel>
  );
}
