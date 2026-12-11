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
        className="cursor-pointer rounded-full bg-[#F2ECE0] px-3 py-1 text-[11.5px] font-medium text-[#161412] ring-1 ring-[#161412]/[0.08] transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-[#161412] hover:text-[#F5F1E8]"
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
      className="flex items-center gap-1.5"
    >
      <input
        autoFocus
        aria-label={ariaLabel}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setEditing(false);
        }}
        className="w-28 rounded-full bg-[#FFFDF9] px-3 py-1 text-[12px] text-[#161412] ring-1 ring-[#B86B11] focus:outline-none"
      />
      <button
        type="submit"
        disabled={disabled}
        className="cursor-pointer rounded-full bg-[#161412] px-2.5 py-1 text-[10px] font-semibold text-[#F5F1E8] disabled:opacity-60"
      >
        Save
      </button>
      <button
        type="button"
        onClick={() => setEditing(false)}
        aria-label="Cancel edit"
        className="cursor-pointer rounded-full bg-[#F2ECE0] px-2 py-1 text-[10px] text-[#5F5950] ring-1 ring-[#161412]/[0.1] hover:text-[#161412]"
      >
        ✕
      </button>
    </form>
  );
}
