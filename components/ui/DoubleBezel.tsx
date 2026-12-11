import type { CSSProperties, ReactNode } from "react";

interface DoubleBezelProps {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  tone?: "default" | "amber";
  style?: CSSProperties;
}

export function DoubleBezel({
  children,
  className = "",
  innerClassName = "",
  tone = "default",
  style,
}: DoubleBezelProps) {
  const outerTone =
    tone === "amber"
      ? "bg-[#f5a524]/[0.07] ring-1 ring-[#f5a524]/25"
      : "bg-white/[0.03] ring-1 ring-white/[0.07]";

  const innerTone =
    tone === "amber"
      ? "bg-[#1a140c]/95 shadow-[inset_0_1px_0_rgba(245,165,36,0.18)]"
      : "bg-[#0a1322]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]";

  return (
    <div style={style} className={`rounded-[24px] p-[5px] ${outerTone} ${className}`}>
      <div className={`h-full rounded-[19px] ${innerTone} ${innerClassName}`}>{children}</div>
    </div>
  );
}
