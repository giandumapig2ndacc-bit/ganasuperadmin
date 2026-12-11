import Link from "next/link";
import type { ReactNode } from "react";

interface BaseProps {
  children: ReactNode;
  variant?: "primary" | "secondary" | "copper";
  icon?: "arrow" | "plus" | "back";
  className?: string;
}

type PillButtonProps =
  | (BaseProps & { href: string; onClick?: never; type?: never; disabled?: never })
  | (BaseProps & {
      href?: never;
      onClick?: () => void;
      type?: "button" | "submit";
      disabled?: boolean;
    });

function TrailingIcon({
  icon,
  variant,
}: {
  icon: "arrow" | "plus" | "back";
  variant: "primary" | "secondary" | "copper";
}) {
  const wellClass =
    variant === "primary"
      ? "bg-[#FFFDF9]/15 text-[#F5F1E8]"
      : variant === "copper"
      ? "bg-[#161412]/15 text-[#161412]"
      : "bg-[#161412]/[0.07] text-[#161412]";

  return (
    <span
      className={`flex size-[28px] shrink-0 items-center justify-center rounded-full transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-105 ${
        icon === "arrow"
          ? "group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
          : icon === "back"
          ? "group-hover:-translate-x-0.5"
          : "group-hover:rotate-90"
      } ${wellClass}`}
      aria-hidden="true"
    >
      {icon === "plus" ? (
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
          <path d="M6 2.25V9.75M2.25 6H9.75" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
        </svg>
      ) : icon === "back" ? (
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
          <path d="M8.5 6H3.5M3.5 6L6 3.5M3.5 6L6 8.5" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
          <path d="M3.5 8.5L8.5 3.5M8.5 3.5H4.5M8.5 3.5V7.5" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  );
}

export function PillButton(props: PillButtonProps) {
  const { children, variant = "primary", icon = "arrow", className = "" } = props;

  const baseStyles =
    "group inline-flex cursor-pointer items-center justify-between gap-3 rounded-full py-[5px] pl-[18px] pr-[6px] text-[12.5px] font-medium tracking-[-0.01em] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98]";

  const toneStyles =
    variant === "primary"
      ? "bg-[#161412] text-[#F5F1E8] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-[#27231F]"
      : variant === "copper"
      ? "bg-[#F5A524] text-[#161412] shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] hover:bg-[#F7B23F]"
      : "bg-[#F2ECE0] text-[#161412] ring-1 ring-[#161412]/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] hover:bg-[#E8E0D0]";

  if (typeof props.href === "string") {
    return (
      <Link href={props.href} className={`${baseStyles} ${toneStyles} ${className}`}>
        <span>{children}</span>
        <TrailingIcon icon={icon} variant={variant} />
      </Link>
    );
  }

  return (
    <button
      type={props.type ?? "button"}
      onClick={props.onClick}
      disabled={props.disabled}
      className={`${baseStyles} ${toneStyles} disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    >
      <span>{children}</span>
      <TrailingIcon icon={icon} variant={variant} />
    </button>
  );
}
