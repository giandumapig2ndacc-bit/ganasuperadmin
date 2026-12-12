"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isSuperAdminUser, isValidSlug, parseCreateOrgInput, readOnlyErrorForSlug } from "@/lib/routing";
import { createClient } from "@/lib/supabase/server";

export interface ActionResult {
  ok: boolean;
  error?: string;
}

async function requireSuperAdmin(errorMessage: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!isSuperAdminUser(user)) {
    return { ok: false as const, supabase, error: errorMessage };
  }
  return { ok: true as const, supabase };
}

async function getLiveOrgReadOnlyError(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string
): Promise<string | null> {
  const { data } = await supabase
    .from("organizations")
    .select("slug")
    .eq("id", organizationId)
    .maybeSingle();
  return readOnlyErrorForSlug(data?.slug);
}

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function createOrganizationAction(formData: FormData): Promise<ActionResult> {
  const guard = await requireSuperAdmin("Only Super Admins can create organizations.");
  if (!guard.ok) return { ok: false, error: guard.error };
  const supabase = guard.supabase;

  const parsed = parseCreateOrgInput(formData);
  if (!parsed.ok) return parsed;

  const {
    slug,
    name,
    tagline,
    iconKey,
    accentColor,
    adminName,
    adminEmail,
    revenueCents,
    customersCount,
    closedDealsCount,
  } = parsed.data;

  const { error } = await supabase.rpc("create_organization_with_defaults", {
    p_slug: slug,
    p_name: name,
    p_tagline: tagline,
    p_icon_key: iconKey,
    p_accent_color: accentColor,
    p_admin_name: adminName,
    p_admin_email: adminEmail,
    p_revenue_cents: revenueCents,
    p_customers_count: customersCount,
    p_closed_deals_count: closedDealsCount,
  });

  if (error) {
    if (error.code === "23505") {
      return { ok: false, error: "An organization with a similar name already exists." };
    }
    return { ok: false, error: error.message };
  }

  revalidatePath("/dashboard");
  revalidatePath("/organizations");
  revalidatePath("/products");
  return { ok: true };
}

export async function toggleOrganizationStatusAction(
  orgId: string,
  nextStatus: "ACTIVE" | "INACTIVE"
): Promise<ActionResult> {
  const guard = await requireSuperAdmin("Only Super Admins can change organization status.");
  if (!guard.ok) return { ok: false, error: guard.error };
  const supabase = guard.supabase;

  const { data, error } = await supabase
    .from("organizations")
    .update({ status: nextStatus })
    .eq("id", orgId)
    .select("id");

  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0) {
    return { ok: false, error: "Organization not found or not permitted." };
  }

  revalidatePath("/dashboard");
  revalidatePath("/organizations");
  return { ok: true };
}

export async function updateProductAvailabilityAction(
  productId: string,
  availability: string
): Promise<ActionResult> {
  const guard = await requireSuperAdmin("Only Super Admins can update products.");
  if (!guard.ok) return { ok: false, error: guard.error };
  const supabase = guard.supabase;

  const clean = availability.trim();
  if (!clean) return { ok: false, error: "Availability cannot be empty." };

  const { data: existing } = await supabase
    .from("products")
    .select("organization_id")
    .eq("id", productId)
    .maybeSingle();
  if (existing) {
    const readOnlyErr = await getLiveOrgReadOnlyError(supabase, existing.organization_id);
    if (readOnlyErr) return { ok: false, error: readOnlyErr };
  }

  const today = new Date().toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "Asia/Manila",
  });
  const { data, error } = await supabase
    .from("products")
    .update({ availability: clean, updated_label: today })
    .eq("id", productId)
    .select("id");

  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0) {
    return { ok: false, error: "Product not found or not permitted." };
  }

  revalidatePath("/products");
  return { ok: true };
}

export async function createOrgRecordAction(formData: FormData): Promise<ActionResult> {
  const guard = await requireSuperAdmin("Only Super Admins can add records.");
  if (!guard.ok) return { ok: false, error: guard.error };
  const supabase = guard.supabase;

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

  const slugErr =
    readOnlyErrorForSlug(slug) ?? (await getLiveOrgReadOnlyError(supabase, organizationId));
  if (slugErr) {
    return { ok: false, error: slugErr };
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

  const { error: logError } = await supabase.from("activity_logs").insert({
    organization_id: organizationId,
    message: `Added record ${referenceCode} for ${customerName}`,
    indicator_color: "#60a5fa",
    time_label: "Just now",
  });

  if (logError) {
    console.error("Failed to write record activity log:", logError.message);
  }

  if (isValidSlug(slug)) revalidatePath(`/orgs/${slug}`);
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function updateOrgRecordStatusAction(
  recordId: string,
  status: string,
  slug: string
): Promise<ActionResult> {
  const guard = await requireSuperAdmin("Only Super Admins can update records.");
  if (!guard.ok) return { ok: false, error: guard.error };
  const supabase = guard.supabase;

  const clean = status.trim();
  if (!clean) return { ok: false, error: "Status cannot be empty." };
  const directErr = readOnlyErrorForSlug(slug);
  if (directErr) {
    return { ok: false, error: directErr };
  }

  const { data: existing } = await supabase
    .from("org_records")
    .select("organization_id")
    .eq("id", recordId)
    .maybeSingle();
  if (existing) {
    const readOnlyErr = await getLiveOrgReadOnlyError(supabase, existing.organization_id);
    if (readOnlyErr) return { ok: false, error: readOnlyErr };
  }

  const { data, error } = await supabase
    .from("org_records")
    .update({ status: clean })
    .eq("id", recordId)
    .select("id");

  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0) {
    return { ok: false, error: "Record not found or not permitted." };
  }

  if (isValidSlug(slug)) revalidatePath(`/orgs/${slug}`);
  return { ok: true };
}

export async function updatePipelineStageAction(
  stageId: string,
  count: number,
  slug: string
): Promise<ActionResult> {
  const guard = await requireSuperAdmin("Only Super Admins can update pipeline stages.");
  if (!guard.ok) return { ok: false, error: guard.error };
  const supabase = guard.supabase;

  if (!Number.isFinite(count)) {
    return { ok: false, error: "Invalid pipeline stage count." };
  }
  const directErr = readOnlyErrorForSlug(slug);
  if (directErr) {
    return { ok: false, error: directErr };
  }

  const { data: existing } = await supabase
    .from("pipeline_stages")
    .select("organization_id")
    .eq("id", stageId)
    .maybeSingle();
  if (existing) {
    const readOnlyErr = await getLiveOrgReadOnlyError(supabase, existing.organization_id);
    if (readOnlyErr) return { ok: false, error: readOnlyErr };
  }

  const nextCount = Math.max(0, Math.round(count));
  const { data, error } = await supabase
    .from("pipeline_stages")
    .update({ count: nextCount })
    .eq("id", stageId)
    .select("id");

  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0) {
    return { ok: false, error: "Pipeline stage not found or not permitted." };
  }

  if (isValidSlug(slug)) revalidatePath(`/orgs/${slug}`);
  return { ok: true };
}

export async function saveOlapViewAction(
  name: string,
  config: Record<string, unknown>
): Promise<ActionResult & { id?: string }> {
  const guard = await requireSuperAdmin("Only Super Admins can save OLAP views.");
  if (!guard.ok) return { ok: false, error: guard.error };

  const clean = name.trim();
  if (!clean) return { ok: false, error: "View name is required." };

  const { data, error } = await guard.supabase
    .from("sa_olap_saved_views")
    .insert({ name: clean, config })
    .select("id")
    .single();

  if (error) return { ok: false, error: error.message };
  revalidatePath("/olap");
  return { ok: true, id: data?.id };
}

export async function deleteOlapViewAction(viewId: string): Promise<ActionResult> {
  const guard = await requireSuperAdmin("Only Super Admins can delete OLAP views.");
  if (!guard.ok) return { ok: false, error: guard.error };

  const { error } = await guard.supabase.from("sa_olap_saved_views").delete().eq("id", viewId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/olap");
  return { ok: true };
}
