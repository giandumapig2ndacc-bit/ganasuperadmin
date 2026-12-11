import { Suspense } from "react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { requireWorkspaceContext } from "@/lib/supabase/server";

async function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  const { profile, isSuperAdmin, organizations } = await requireWorkspaceContext();

  return (
    <WorkspaceShell profile={profile} isSuperAdmin={isSuperAdmin} organizations={organizations}>
      {children}
    </WorkspaceShell>
  );
}

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[100dvh] items-center justify-center bg-[#050a14] text-[13px] text-[#91a0b7]">
          Loading workspace...
        </div>
      }
    >
      <AuthenticatedShell>{children}</AuthenticatedShell>
    </Suspense>
  );
}
