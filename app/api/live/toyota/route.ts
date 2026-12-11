import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchToyotaSnapshot } from "@/lib/toyota";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isSuperAdmin = user.app_metadata?.role === "super_admin";
  let toyotaOrgId: string | undefined;

  if (isSuperAdmin) {
    const { data: toyotaOrg } = await supabase
      .from("organizations")
      .select("id")
      .eq("slug", "toyota-dealership")
      .maybeSingle();
    toyotaOrgId = toyotaOrg?.id;
  } else {
    const { data: profile } = await supabase
      .from("profiles")
      .select("organization_id, organizations(slug)")
      .eq("id", user.id)
      .single();
    const orgData = profile?.organizations as unknown as { slug: string } | null;
    if (orgData?.slug !== "toyota-dealership") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    toyotaOrgId = profile?.organization_id ?? undefined;
  }

  const result = await fetchToyotaSnapshot(toyotaOrgId);
  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}
