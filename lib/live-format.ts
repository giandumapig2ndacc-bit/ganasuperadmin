const MANILA_YEAR_MONTH = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  timeZone: "Asia/Manila",
});

const MANILA_DATE_FMT = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Asia/Manila",
});

export function resolveManilaDay(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  if (!/[T\s]\d{2}:\d{2}/.test(trimmed)) {
    const bare = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
    if (bare) return bare[1];
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return MANILA_DATE_FMT.format(d);
}

export function formatPhp(amount: number): string {
  return `₱${Math.round(amount).toLocaleString("en-US")}`;
}

export function fmtShortDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "Asia/Manila" });
}

export function resolveYearMonth(iso: string | null): string | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  // Bare YYYY-MM-DD dates carry no timezone offset; timestamps with a time shift in Asia/Manila.
  if (!/[T\s]\d{2}:\d{2}/.test(trimmed)) {
    const bare = /^(\d{4})-(\d{2})/.exec(trimmed);
    if (bare) return `${bare[1]}-${bare[2]}`;
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return MANILA_YEAR_MONTH.format(d);
}

export function fmtRelativeAge(iso: string | null, nowMs: number): string {
  if (!iso) return "now";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "now";
  const diffMin = Math.max(0, Math.floor((nowMs - t) / 60_000));
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return `${Math.floor(diffHr / 24)}d`;
}
