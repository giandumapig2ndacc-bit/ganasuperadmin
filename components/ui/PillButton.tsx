import Link from "next/link";
import type { ReactNode } from "react";

interface BaseProps {
  children: ReactNode;
  variant?: "primary" | "secondary";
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

function TrailingIcon({ icon, variant }: { icon: "arrow" | "plus" | "back"; variant: "primary" | "secondary" }) {
  const wellClass =
    variant === "primary"
      ? "bg-[#07101f]/15 text-[#07101f]"
      : "bg-white/[0.08] text-[#f4f7fb]";

  return (
    <span
      className={`flex size-[26px] shrink-0 items-center justify-center rounded-full transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-105 ${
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
          <path d="M6 2.25V9.75M2.25 6H9.75" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      ) : icon === "back" ? (
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
          <path d="M8.5 6H3.5M3.5 6L6 3.5M3.5 6L6 8.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
          <path d="M3.5 8.5L8.5 3.5M8.5 3.5H4.5M8.5 3.5V7.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  );
}

export function PillButton(props: PillButtonProps) {
  const { children, variant = "primary", icon = "arrow", className = "" } = props;

  const baseStyles =
    "group inline-flex cursor-pointer items-center justify-between gap-3 rounded-full py-[5px] pl-[18px] pr-[6px] text-[12px] font-semibold tracking-[-0.01em] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98]";

  const toneStyles =
    variant === "primary"
      ? "bg-[#f5a524] text-[#07101f] shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] hover:bg-[#f7b140]"
      : "bg-white/[0.05] text-[#f4f7fb] ring-1 ring-white/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] hover:bg-white/[0.09] hover:ring-[#f5a524]/40";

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
