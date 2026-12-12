import { createExternalRealtimeSubscriber } from "@/lib/external-supabase";
import { fetchToyotaSnapshot, getToyotaRealtimeConfig } from "@/lib/toyota";

const TOYOTA_TABLES = [
  "vehicles",
  "units",
  "customers",
  "sales",
  "test_drives",
  "inquiries_services",
  "activity_log",
] as const;

export const subscribeToyotaRealtime = createExternalRealtimeSubscriber({
  channelName: "toyota-superadmin-realtime",
  tables: TOYOTA_TABLES,
  getRealtimeConfig: getToyotaRealtimeConfig,
  fetchSnapshot: fetchToyotaSnapshot,
});
