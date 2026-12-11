import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { authorizeToyotaAccess, fetchToyotaSnapshot } from "@/lib/toyota";

export async function GET() {
  const supabase = await createClient();
  const auth = await authorizeToyotaAccess(supabase);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const result = await fetchToyotaSnapshot(auth.toyotaOrgId);
  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}
