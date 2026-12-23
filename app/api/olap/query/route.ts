import { NextResponse } from "next/server";
import type { OlapQueryConfig } from "@/lib/olap-etl";
import { executeOlapQuery } from "@/lib/olap-server";
import { authorizeSuperAdminCheck } from "@/lib/routing";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const check = authorizeSuperAdminCheck(user);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  let body: Partial<OlapQueryConfig> & { include_facets?: boolean } = {};
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Invalid JSON query payload." }, { status: 400 });
    }
    body = parsed as Partial<OlapQueryConfig> & { include_facets?: boolean };
  } catch {
    return NextResponse.json({ error: "Invalid JSON query payload." }, { status: 400 });
  }

  const res = await executeOlapQuery(supabase, body, Boolean(body.include_facets));
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 400 });
  }

  return NextResponse.json(res.data, {
    headers: { "Cache-Control": "no-store" },
  });
}
