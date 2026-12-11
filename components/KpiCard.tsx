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
}

export function KpiCard({ label, value, detail, icon }: KpiCardProps) {
  const iconSrc = KPI_ICON_SRC[icon] ?? "/icons/boxes.svg";

  return (
    <div className="flex flex-col gap-[12px] rounded-[14px] border border-[#253650] bg-[#0e1a2d] p-[18px] shadow-[0px_8px_24px_0px_#00000030]">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-normal uppercase tracking-wide text-[#91a0b7]">
          {label}
        </p>
        <div className="flex size-[30px] shrink-0 items-center justify-center rounded-[6px] bg-[#3b2a14]">
          <img src={iconSrc} alt="" width={15} height={15} className="shrink-0" />
        </div>
      </div>
      <p className="text-[26px] font-normal leading-tight text-[#f4f7fb]">{value}</p>
      <p className="text-[11px] font-normal text-[#32d583]">{detail}</p>
    </div>
  );
}
