import { after, NextResponse } from "next/server";
import { authorizeSuperAdminLiveAccess } from "@/lib/external-supabase";
import { saveDbSnapshot } from "@/lib/snapshot-cache";
import { createClient } from "@/lib/supabase/server";
import type { ToyotaLiveResult, ToyotaRealtimeEvent } from "@/lib/toyota-metrics";

const encoder = new TextEncoder();

function formatSse(event: string, data: unknown): Uint8Array {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export async function handleLiveJsonResponse(
  orgSlug: string,
  fetchSnapshot: (orgId?: string) => Promise<ToyotaLiveResult>
) {
  const supabase = await createClient();
  const auth = await authorizeSuperAdminLiveAccess(supabase, orgSlug);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const result = await fetchSnapshot(auth.orgId);
  if (result.connected && result.snapshot) {
    after(() => saveDbSnapshot(supabase, orgSlug, result));
  }
  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function handleLiveSseResponse(
  request: Request,
  orgSlug: string,
  getRecentSnapshot: (orgId?: string) => Promise<ToyotaLiveResult>,
  subscribeRealtime: (
    orgId: string | undefined,
    listener: (ev: ToyotaRealtimeEvent) => void
  ) => () => void
) {
  const supabase = await createClient();
  const auth = await authorizeSuperAdminLiveAccess(supabase, orgSlug);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let cleanupFn: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let keepAliveTimer: ReturnType<typeof setInterval> | null = null;
      let unsubscribe: (() => void) | null = null;

      const sendChunk = (chunk: Uint8Array) => {
        if (closed) return;
        try {
          controller.enqueue(chunk);
        } catch {
          cleanup();
        }
      };

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (keepAliveTimer) {
          clearInterval(keepAliveTimer);
          keepAliveTimer = null;
        }
        unsubscribe?.();
        unsubscribe = null;
        try {
          controller.close();
        } catch {
          // Stream may already be closed by abort.
        }
      };

      cleanupFn = cleanup;
      request.signal.addEventListener("abort", cleanup, { once: true });

      unsubscribe = subscribeRealtime(auth.orgId, (ev) => {
        if (ev.type === "status") {
          sendChunk(formatSse("status", { status: ev.status }));
        } else {
          if (ev.payload.connected && ev.payload.snapshot) {
            void saveDbSnapshot(supabase, orgSlug, ev.payload);
          }
          sendChunk(formatSse("snapshot", ev.payload));
        }
      });

      // Push initial live snapshot (reusing recent 15s cache or deduped in-flight fetch) and persist to DB cache.
      void getRecentSnapshot(auth.orgId).then((initial) => {
        if (initial.connected && initial.snapshot) {
          void saveDbSnapshot(supabase, orgSlug, initial);
        }
        sendChunk(formatSse("snapshot", initial));
      });

      keepAliveTimer = setInterval(() => {
        sendChunk(encoder.encode(": keepalive\n\n"));
      }, 20_000);
    },
    cancel() {
      cleanupFn?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
