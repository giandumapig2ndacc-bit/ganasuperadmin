import { fetchFoodSnapshot } from "@/lib/food";
import { handleLiveJsonResponse } from "@/lib/live-sse";

export async function GET() {
  return handleLiveJsonResponse("the-hungry-moon", fetchFoodSnapshot);
}
