"use client";

import { useEffect, type ReactNode } from "react";
import { DoubleBezel } from "@/components/ui/DoubleBezel";

interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  eyebrow: string;
  title: string;
  maxWidthClass?: string;
  children: ReactNode;
}

export function ModalShell({
  open,
  onClose,
  eyebrow,
  title,
  maxWidthClass = "max-w-[440px]",
  children,
}: ModalShellProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#050a14]/80 p-4 backdrop-blur-2xl"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <DoubleBezel
        className={`animate-reveal my-auto w-full ${maxWidthClass}`}
        innerClassName="max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 sm:p-7"
      >
        <div className="mb-5 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#f5a524]">
              {eyebrow}
            </span>
            <h2 className="text-[19px] font-semibold text-[#f4f7fb]">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex size-8 cursor-pointer items-center justify-center rounded-full bg-white/[0.05] text-[#91a0b7] ring-1 ring-white/[0.08] transition-colors hover:text-[#f4f7fb]"
          >
            ✕
          </button>
        </div>
        {children}
      </DoubleBezel>
    </div>
  );
}
