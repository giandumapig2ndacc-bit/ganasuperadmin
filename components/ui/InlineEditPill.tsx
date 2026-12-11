"use client";

import { useState } from "react";

interface InlineEditPillProps {
  value: string;
  disabled?: boolean;
  ariaLabel: string;
  onSave: (nextValue: string) => void;
}

export function InlineEditPill({
  value,
  disabled = false,
  ariaLabel,
  onSave,
}: InlineEditPillProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
        title="Click to edit"
        className="cursor-pointer rounded-full bg-white/[0.03] px-2.5 py-0.5 text-[11.5px] text-[#91a0b7] ring-1 ring-white/[0.06] transition-colors hover:text-[#f5a524] hover:ring-[#f5a524]/40"
      >
        {value}
      </button>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = draft.trim();
        if (!trimmed) return;
        onSave(trimmed);
        setEditing(false);
      }}
      className="flex flex-wrap items-center gap-1.5"
    >
      <input
        autoFocus
        aria-label={ariaLabel}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setEditing(false);
        }}
        className="min-w-0 w-28 max-w-full flex-1 rounded-full bg-[#050a14] px-3 py-1.5 text-[12px] text-[#f4f7fb] ring-1 ring-[#f5a524]/60 focus:outline-none sm:flex-none"
      />
      <button
        type="submit"
        disabled={disabled}
        className="min-h-[28px] cursor-pointer rounded-full bg-[#f5a524] px-2.5 py-1 text-[10px] font-bold text-[#07101f] disabled:opacity-60"
      >
        Save
      </button>
      <button
        type="button"
        onClick={() => setEditing(false)}
        aria-label="Cancel edit"
        className="min-h-[28px] cursor-pointer rounded-full bg-white/[0.05] px-2.5 py-1 text-[10px] text-[#91a0b7] ring-1 ring-white/[0.08] hover:text-[#f4f7fb]"
      >
        ✕
      </button>
    </form>
  );
}
