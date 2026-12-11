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
  maxWidthClass = "max-w-[460px]",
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#161412]/35 p-4 backdrop-blur-2xl"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <DoubleBezel className={`animate-reveal w-full ${maxWidthClass}`} innerClassName="p-7 sm:p-8">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <span className="inline-block rounded-full bg-[#F2ECE0] px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.2em] text-[#B86B11] ring-1 ring-[#161412]/[0.08]">
              {eyebrow}
            </span>
            <h2 className="mt-2 font-serif text-[26px] font-normal leading-tight tracking-[-0.02em] text-[#161412]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#F2ECE0] text-[#5F5950] ring-1 ring-[#161412]/[0.1] transition-colors hover:bg-[#161412] hover:text-[#F5F1E8]"
          >
            ✕
          </button>
        </div>
        {children}
      </DoubleBezel>
    </div>
  );
}
