import { after, NextResponse } from "next/server";
import { authorizeSuperAdminLiveAccess } from "@/lib/external-supabase";
import { authorizeSuperAdminCheck } from "@/lib/routing";
import { saveDbSnapshot } from "@/lib/snapshot-cache";
import { createClient } from "@/lib/supabase/server";
import type { ToyotaLiveResult, ToyotaRealtimeEvent } from "@/lib/toyota-metrics";

const encoder = new TextEncoder();
// Close cleanly before Vercel serverless timeouts so EventSource reconnects and re-validates session auth.
const MAX_SSE_LIFETIME_MS = 50_000;
// Reuse warm in-memory snapshot across routine 50s SSE rotations; Realtime pushes live changes immediately.
const SSE_WARM_CACHE_MS = 300_000;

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
  getRecentSnapshot: (orgId?: string, maxAgeMs?: number) => Promise<ToyotaLiveResult>,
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
      let maxLifetimeTimer: ReturnType<typeof setTimeout> | null = null;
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
        if (maxLifetimeTimer) {
          clearTimeout(maxLifetimeTimer);
          maxLifetimeTimer = null;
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
      sendChunk(encoder.encode("retry: 500\n\n"));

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

      // Push warm snapshot on connect (reusing 5m cache across planned 50s SSE rotations) and persist to DB cache.
      void getRecentSnapshot(auth.orgId, SSE_WARM_CACHE_MS)
        .then((initial) => {
          if (initial.connected && initial.snapshot) {
            void saveDbSnapshot(supabase, orgSlug, initial);
          }
          sendChunk(formatSse("snapshot", initial));
        })
        .catch((err) => {
          sendChunk(
            formatSse("snapshot", {
              connected: false,
              fetchedAt: new Date().toISOString(),
              adminUrl: "",
              error: err instanceof Error ? err.message : "Live snapshot fetch failed.",
              snapshot: null,
            })
          );
        });

      keepAliveTimer = setInterval(() => {
        void supabase.auth
          .getUser()
          .then(({ data: { user } }) => {
            if (!authorizeSuperAdminCheck(user).ok) {
              sendChunk(formatSse("status", { status: "offline" }));
              cleanup();
              return;
            }
            sendChunk(encoder.encode(": keepalive\n\n"));
          })
          .catch(() => {
            cleanup();
          });
      }, 20_000);

      maxLifetimeTimer = setTimeout(() => {
        sendChunk(formatSse("rotate", {}));
        cleanup();
      }, MAX_SSE_LIFETIME_MS);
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
