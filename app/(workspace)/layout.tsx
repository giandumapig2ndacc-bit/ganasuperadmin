import { Suspense } from "react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { requireWorkspaceContext } from "@/lib/supabase/server";

async function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  const { profile, organizations } = await requireWorkspaceContext();

  return (
    <WorkspaceShell profile={profile} organizations={organizations}>
      {children}
    </WorkspaceShell>
  );
}

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[100dvh] items-center justify-center bg-[#F5F1E8] text-[13px] text-[#5F5950]">
          Loading workspace...
        </div>
      }
    >
      <AuthenticatedShell>{children}</AuthenticatedShell>
    </Suspense>
  );
}
