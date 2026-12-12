import { handleLiveSseResponse } from "@/lib/live-sse";
import { getRecentOrFreshToyotaSnapshot } from "@/lib/toyota";
import { subscribeToyotaRealtime } from "@/lib/toyota-realtime";

export async function GET(request: Request) {
  return handleLiveSseResponse(
    request,
    "toyota-dealership",
    getRecentOrFreshToyotaSnapshot,
    subscribeToyotaRealtime
  );
}
