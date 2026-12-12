import { getRecentOrFreshFoodSnapshot } from "@/lib/food";
import { subscribeFoodRealtime } from "@/lib/food-realtime";
import { handleLiveSseResponse } from "@/lib/live-sse";

export async function GET(request: Request) {
  return handleLiveSseResponse(
    request,
    "the-hungry-moon",
    getRecentOrFreshFoodSnapshot,
    subscribeFoodRealtime
  );
}
