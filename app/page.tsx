import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

async function RootRedirect() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  if (user.app_metadata?.role === "super_admin") {
    redirect("/dashboard");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("organizations(slug)")
    .eq("id", user.id)
    .single();

  const orgData = profile?.organizations as unknown as { slug: string } | null;
  redirect(orgData?.slug ? `/orgs/${orgData.slug}` : "/login");
  return null;
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#07101f] text-[13px] text-[#91a0b7]">
          Redirecting...
        </div>
      }
    >
      <RootRedirect />
    </Suspense>
  );
}
