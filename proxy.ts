import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const SUPER_ADMIN_ROUTES = ["/dashboard", "/organizations", "/products"];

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
  const isLoginPage = pathname === "/login";
  const isProtected =
    SUPER_ADMIN_ROUTES.some((r) => pathname.startsWith(r)) || pathname.startsWith("/orgs");

  if (!user && isProtected) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (user) {
    const role = (user.app_metadata?.role as string | undefined) ?? "org_admin";

    if (isLoginPage || pathname === "/") {
      if (role === "super_admin") {
        return NextResponse.redirect(new URL("/dashboard", request.url));
      }
      const { data: profile } = await supabase
        .from("profiles")
        .select("organizations(slug)")
        .eq("id", user.id)
        .single();
      const orgData = profile?.organizations as unknown as { slug: string } | null;
      const target = orgData?.slug ? `/orgs/${orgData.slug}` : "/login";
      return NextResponse.redirect(new URL(target, request.url));
    }

    if (role !== "super_admin" && SUPER_ADMIN_ROUTES.some((r) => pathname.startsWith(r))) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("organizations(slug)")
        .eq("id", user.id)
        .single();
      const orgData = profile?.organizations as unknown as { slug: string } | null;
      const target = orgData?.slug ? `/orgs/${orgData.slug}` : "/login";
      return NextResponse.redirect(new URL(target, request.url));
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icons/.*|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
