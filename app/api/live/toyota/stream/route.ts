import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { authorizeToyotaAccess, getRecentOrFreshToyotaSnapshot } from "@/lib/toyota";
import { subscribeToyotaRealtime } from "@/lib/toyota-realtime";

const encoder = new TextEncoder();

function formatSse(event: string, data: unknown): Uint8Array {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const auth = await authorizeToyotaAccess(supabase);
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

      unsubscribe = subscribeToyotaRealtime(auth.toyotaOrgId, (ev) => {
        if (ev.type === "status") {
          sendChunk(formatSse("status", { status: ev.status }));
        } else {
          sendChunk(formatSse("snapshot", ev.payload));
        }
      });

      // Push an initial snapshot (reusing recent SSR cache within 3s to prevent double Toyota fetches).
      void getRecentOrFreshToyotaSnapshot(auth.toyotaOrgId).then((initial) => {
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
