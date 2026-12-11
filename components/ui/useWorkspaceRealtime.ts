"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";

export function useWorkspaceRealtime(
  tables: string[],
  organizationId?: string,
  enabled = true
) {
  const router = useRouter();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tablesKey = tables.join(",");

  useEffect(() => {
    if (!enabled || !tablesKey) return;

    const supabase = createClient();
    const channelName = `workspace-rt-${tablesKey}-${organizationId ?? "all"}`;
    const channel = supabase.channel(channelName);

    const scheduleRefresh = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        router.refresh();
      }, 250);
    };

    for (const table of tablesKey.split(",")) {
      channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table,
          ...(organizationId ? { filter: `organization_id=eq.${organizationId}` } : {}),
        },
        scheduleRefresh
      );
    }

    channel.subscribe();

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [tablesKey, organizationId, enabled, router]);
}
