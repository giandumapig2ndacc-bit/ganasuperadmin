import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Organization, Profile } from "@/lib/types";

export async function createClient() {
  // Defer past Next.js 16 Partial Prefetching prerender before @supabase/ssr reads Date.now()/crypto.
  await io();
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Safe to ignore when called from a Server Component; proxy.ts handles token refresh.
          }
        },
      },
    }
  );
}

// Per-request memoization prevents duplicate auth/org queries between WorkspaceLayout and child pages.
export const requireWorkspaceContext = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.app_metadata?.role !== "super_admin") {
    redirect("/login");
  }

  const [{ data: profile }, { data: orgs }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, email, full_name, role, organization_id")
      .eq("id", user.id)
      .single<Profile>(),
    supabase
      .from("organizations")
      .select("*")
      .order("created_at", { ascending: true }),
  ]);

  if (!profile) {
    redirect("/login");
  }

  return {
    supabase,
    user,
    profile,
    isSuperAdmin: true,
    organizations: (orgs ?? []) as Organization[],
  };
});
