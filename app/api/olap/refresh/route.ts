import { NextResponse } from "next/server";
import { runOlapCubeRefresh } from "@/lib/olap-server";
import { authorizeSuperAdminCheck } from "@/lib/routing";
import { createClient } from "@/lib/supabase/server";

export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const check = authorizeSuperAdminCheck(user);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const result = await runOlapCubeRefresh(supabase);
  return NextResponse.json(result, {
    status: result.ok ? 200 : 500,
    headers: { "Cache-Control": "no-store" },
  });
}
