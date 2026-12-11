import type { CSSProperties, ReactNode } from "react";

interface DoubleBezelProps {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  tone?: "paper" | "espresso" | "amber";
  style?: CSSProperties;
}

export function DoubleBezel({
  children,
  className = "",
  innerClassName = "",
  tone = "paper",
  style,
}: DoubleBezelProps) {
  const outerTone =
    tone === "espresso"
      ? "bg-[#161412]/[0.08] ring-1 ring-[#161412]/[0.14]"
      : tone === "amber"
      ? "bg-[#B86B11]/[0.1] ring-1 ring-[#B86B11]/25"
      : "bg-[#161412]/[0.04] ring-1 ring-[#161412]/[0.08]";

  const innerTone =
    tone === "espresso"
      ? "bg-[#161412] text-[#F5F1E8] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_22px_50px_-24px_rgba(22,20,18,0.45)]"
      : tone === "amber"
      ? "bg-[#FFF8ED] text-[#161412] shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_18px_40px_-24px_rgba(184,107,17,0.22)]"
      : "bg-[#FFFDF9] text-[#161412] shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_20px_45px_-28px_rgba(22,20,18,0.18)]";

  return (
    <div style={style} className={`rounded-[28px] p-[6px] ${outerTone} ${className}`}>
      <div className={`h-full rounded-[22px] ${innerTone} ${innerClassName}`}>{children}</div>
    </div>
  );
}
