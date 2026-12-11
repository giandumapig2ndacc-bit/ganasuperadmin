"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { slugify, type IconKey } from "@/lib/types";

export interface ActionResult {
  ok: boolean;
  error?: string;
}

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function createOrganizationAction(formData: FormData): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.app_metadata?.role !== "super_admin") {
    return { ok: false, error: "Only Super Admins can create organizations." };
  }

  const name = String(formData.get("name") ?? "").trim();
  const tagline = String(formData.get("tagline") ?? "").trim();
  const iconKey = String(formData.get("icon_key") ?? "building") as IconKey;
  const adminName = String(formData.get("admin_name") ?? "").trim();
  const adminEmail = String(formData.get("admin_email") ?? "").trim();
  const revenueDollars = Number(formData.get("revenue_dollars") ?? 0);
  const customersCount = Number(formData.get("customers_count") ?? 0);
  const closedDealsCount = Number(formData.get("closed_deals_count") ?? 0);

  if (!name || !tagline || !adminName || !adminEmail) {
    return { ok: false, error: "Please fill in all required organization fields." };
  }

  const slug = slugify(name);
  if (!slug) {
    return { ok: false, error: "Organization name must contain valid characters." };
  }

  const accentMap: Record<IconKey, string> = {
    factory: "#f97316",
    wrench: "#60a5fa",
    car: "#f5a524",
    building: "#32d583",
  };

  const revenueCents = Math.max(0, Math.round((Number.isFinite(revenueDollars) ? revenueDollars : 0) * 100));
  const customers = Math.max(0, Math.round(Number.isFinite(customersCount) ? customersCount : 0));
  const closedDeals = Math.max(0, Math.round(Number.isFinite(closedDealsCount) ? closedDealsCount : 0));

  const { data: org, error } = await supabase
    .from("organizations")
    .insert({
      slug,
      name,
      tagline,
      icon_key: ["factory", "wrench", "car", "building"].includes(iconKey) ? iconKey : "building",
      accent_color: accentMap[iconKey] ?? "#f5a524",
      status: "ACTIVE",
      admin_name: adminName,
      admin_email: adminEmail,
      revenue_cents: revenueCents,
      customers_count: customers,
      closed_deals_count: closedDeals,
      dashboard_title: `${name} Dashboard`,
      dashboard_subtitle: `${tagline} • Operational & commercial performance`,
      table_title: "Recent operations",
      table_columns: ["Reference", "Customer", "Item", "Owner", "Status"],
      kpis: [
        { label: "Active orders", value: "12", detail: "Updated just now", icon: "boxes" },
        { label: "Customers", value: String(customers), detail: "Active accounts", icon: "warehouse" },
        { label: "Closed deals", value: String(closedDeals), detail: "This month", icon: "gauge" },
        { label: "SLA health", value: "99.5%", detail: "All systems normal", icon: "shield-check" },
      ],
      summary_panels: [
        { title: "Operations overview", body: `${name} workspace initialized under ${adminName}.` },
        { title: "Commercial summary", body: `${customers} active customers • ${closedDeals} closed deals tracked.` },
      ],
    })
    .select("id, slug")
    .single();

  if (error || !org) {
    return { ok: false, error: error?.message ?? "Failed to create organization." };
  }

  await supabase.from("pipeline_stages").insert([
    { organization_id: org.id, stage_name: "Lead", count: 24, color: "#f5a524", sort_order: 1 },
    { organization_id: org.id, stage_name: "Contacted", count: 16, color: "#f5a524", sort_order: 2 },
    { organization_id: org.id, stage_name: "Negotiation", count: 9, color: "#f5a524", sort_order: 3 },
    { organization_id: org.id, stage_name: "Closed Deal", count: closedDeals || 4, color: "#32d583", sort_order: 4 },
  ]);

  await supabase.from("activity_logs").insert({
    organization_id: org.id,
    message: `${name} onboarded by Super Admin`,
    indicator_color: "#f5a524",
    time_label: "Just now",
  });

  revalidatePath("/dashboard");
  revalidatePath("/organizations");
  revalidatePath("/products");
  return { ok: true };
}

export async function toggleOrganizationStatusAction(orgId: string, nextStatus: "ACTIVE" | "INACTIVE"): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase
    .from("organizations")
    .update({ status: nextStatus })
    .eq("id", orgId);

  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard");
  revalidatePath("/organizations");
  return { ok: true };
}

export async function createProductAction(formData: FormData): Promise<ActionResult> {
  const supabase = await createClient();
  const organizationId = String(formData.get("organization_id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim();
  const unitPriceLabel = String(formData.get("unit_price_label") ?? "").trim();
  const availability = String(formData.get("availability") ?? "").trim();

  if (!organizationId || !name || !category || !unitPriceLabel || !availability) {
    return { ok: false, error: "All product fields are required." };
  }

  const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const { error } = await supabase.from("products").insert({
    organization_id: organizationId,
    name,
    category,
    unit_price_label: unitPriceLabel,
    availability,
    updated_label: today,
  });

  if (error) return { ok: false, error: error.message };
  revalidatePath("/products");
  return { ok: true };
}

export async function updateProductAvailabilityAction(productId: string, availability: string): Promise<ActionResult> {
  const supabase = await createClient();
  const clean = availability.trim();
  if (!clean) return { ok: false, error: "Availability cannot be empty." };

  const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const { error } = await supabase
    .from("products")
    .update({ availability: clean, updated_label: today })
    .eq("id", productId);

  if (error) return { ok: false, error: error.message };
  revalidatePath("/products");
  return { ok: true };
}

export async function createOrgRecordAction(formData: FormData): Promise<ActionResult> {
  const supabase = await createClient();
  const organizationId = String(formData.get("organization_id") ?? "").trim();
  const slug = String(formData.get("slug") ?? "").trim();
  const referenceCode = String(formData.get("reference_code") ?? "").trim();
  const customerName = String(formData.get("customer_name") ?? "").trim();
  const itemLabel = String(formData.get("item_label") ?? "").trim();
  const ownerOrMetric = String(formData.get("owner_or_metric") ?? "").trim();
  const status = String(formData.get("status") ?? "").trim();

  if (!organizationId || !referenceCode || !customerName || !itemLabel || !ownerOrMetric || !status) {
    return { ok: false, error: "All record fields are required." };
  }

  const { error } = await supabase.from("org_records").insert({
    organization_id: organizationId,
    reference_code: referenceCode,
    customer_name: customerName,
    item_label: itemLabel,
    owner_or_metric: ownerOrMetric,
    status,
    sort_order: 0,
  });

  if (error) return { ok: false, error: error.message };

  await supabase.from("activity_logs").insert({
    organization_id: organizationId,
    message: `Added record ${referenceCode} for ${customerName}`,
    indicator_color: "#60a5fa",
    time_label: "Just now",
  });

  revalidatePath(`/orgs/${slug}`);
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function updateOrgRecordStatusAction(
  recordId: string,
  status: string,
  slug: string
): Promise<ActionResult> {
  const supabase = await createClient();
  const clean = status.trim();
  if (!clean) return { ok: false, error: "Status cannot be empty." };

  const { error } = await supabase
    .from("org_records")
    .update({ status: clean })
    .eq("id", recordId);

  if (error) return { ok: false, error: error.message };
  revalidatePath(`/orgs/${slug}`);
  return { ok: true };
}

export async function updatePipelineStageAction(
  stageId: string,
  count: number,
  slug: string
): Promise<ActionResult> {
  const supabase = await createClient();
  const nextCount = Math.max(0, Math.round(count));
  const { error } = await supabase
    .from("pipeline_stages")
    .update({ count: nextCount })
    .eq("id", stageId);

  if (error) return { ok: false, error: error.message };
  revalidatePath(`/orgs/${slug}`);
  return { ok: true };
}
