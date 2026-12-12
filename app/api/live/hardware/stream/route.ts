import { getRecentOrFreshHardwareSnapshot } from "@/lib/hardware";
import { subscribeHardwareRealtime } from "@/lib/hardware-realtime";
import { handleLiveSseResponse } from "@/lib/live-sse";

export async function GET(request: Request) {
  return handleLiveSseResponse(
    request,
    "hardware-services",
    getRecentOrFreshHardwareSnapshot,
    subscribeHardwareRealtime
  );
}
