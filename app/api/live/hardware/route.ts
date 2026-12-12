import { fetchHardwareSnapshot } from "@/lib/hardware";
import { handleLiveJsonResponse } from "@/lib/live-sse";

export async function GET() {
  return handleLiveJsonResponse("hardware-services", fetchHardwareSnapshot);
}
