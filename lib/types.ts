export type IconKey = "factory" | "wrench" | "car" | "building";

export interface OrgKpi {
  label: string;
  value: string;
  detail: string;
  icon: "boxes" | "warehouse" | "gauge" | "shield-check";
}

export interface OrgSummaryPanel {
  title: string;
  body: string;
}

export interface Organization {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  icon_key: IconKey;
  accent_color: string;
  status: "ACTIVE" | "INACTIVE";
  admin_name: string;
  admin_email: string;
  revenue_cents: number;
  customers_count: number;
  closed_deals_count: number;
  dashboard_title: string;
  dashboard_subtitle: string;
  table_title: string;
  table_columns: string[];
  kpis: OrgKpi[];
  summary_panels: OrgSummaryPanel[];
  created_at: string;
}

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: "super_admin" | "org_admin";
  organization_id: string | null;
}

export interface Product {
  id: string;
  organization_id: string;
  name: string;
  category: string;
  unit_price_label: string;
  availability: string;
  updated_label: string;
  created_at: string;
  organizations?: { name: string; slug: string } | null;
}

export interface OrgRecord {
  id: string;
  organization_id: string;
  reference_code: string;
  customer_name: string;
  item_label: string;
  owner_or_metric: string;
  status: string;
  sort_order: number;
  created_at: string;
}

export interface PipelineStage {
  id: string;
  organization_id: string;
  stage_name: string;
  count: number;
  color: string;
  sort_order: number;
}

export interface ActivityLog {
  id: string;
  organization_id: string | null;
  message: string;
  indicator_color: string;
  time_label: string;
  created_at: string;
}

export function formatRevenueCompact(cents: number): string {
  const dollars = cents / 100;
  if (dollars >= 1_000_000) {
    return `$${(dollars / 1_000_000).toFixed(2)}M`;
  }
  if (dollars >= 1_000) {
    return `$${Math.round(dollars / 1_000)}K`;
  }
  return `$${dollars.toLocaleString("en-US")}`;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
