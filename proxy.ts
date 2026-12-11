import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSuperAdminRoute, resolveRouteRedirect } from "@/lib/routing";

async function getOrgSlug(
  supabase: ReturnType<typeof createServerClient>,
  userId: string
): Promise<string | null> {
  const { data: profile } = await supabase
    .from("profiles")
    .select("organizations(slug)")
    .eq("id", userId)
    .single();
  const orgData = profile?.organizations as unknown as { slug: string } | null;
  return orgData?.slug ?? null;
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const role = (user?.app_metadata?.role as string | undefined) ?? "org_admin";

  const needsOrgSlug =
    Boolean(user) &&
    role !== "super_admin" &&
    (pathname === "/login" || pathname === "/" || isSuperAdminRoute(pathname));

  const orgSlug = user && needsOrgSlug ? await getOrgSlug(supabase, user.id) : null;

  const target = resolveRouteRedirect({
    pathname,
    isAuthenticated: Boolean(user),
    role,
    orgSlug,
  });

  if (target) {
    return NextResponse.redirect(new URL(target, request.url));
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!api/|_next/static|_next/image|favicon.ico|icons/.*|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
