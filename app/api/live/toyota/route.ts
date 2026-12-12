import { handleLiveJsonResponse } from "@/lib/live-sse";
import { fetchToyotaSnapshot } from "@/lib/toyota";

export async function GET() {
  return handleLiveJsonResponse("toyota-dealership", fetchToyotaSnapshot);
}
