import { createExternalRealtimeSubscriber } from "@/lib/external-supabase";
import { fetchHardwareSnapshot, getHardwareRealtimeConfig } from "@/lib/hardware";

const HARDWARE_TABLES = [
  "categories",
  "products",
  "inventory",
  "customers",
  "orders",
  "order_items",
  "transactions",
  "inventory_movements",
] as const;

export const subscribeHardwareRealtime = createExternalRealtimeSubscriber({
  channelName: "hardware-superadmin-realtime",
  tables: HARDWARE_TABLES,
  getRealtimeConfig: getHardwareRealtimeConfig,
  fetchSnapshot: fetchHardwareSnapshot,
});
