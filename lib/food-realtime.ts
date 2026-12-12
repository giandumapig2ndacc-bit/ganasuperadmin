import { createExternalRealtimeSubscriber } from "@/lib/external-supabase";
import { fetchFoodSnapshot, getFoodRealtimeConfig } from "@/lib/food";

const FOOD_TABLES = [
  "hm_daily_stats",
  "hm_orders",
  "hm_products",
  "hm_customers",
  "hm_reservations",
  "hm_purchase_orders",
  "hm_wastage",
  "hm_promos",
  "hm_shifts",
  "hm_settings",
] as const;

export const subscribeFoodRealtime = createExternalRealtimeSubscriber({
  channelName: "food-superadmin-realtime",
  tables: FOOD_TABLES,
  getRealtimeConfig: getFoodRealtimeConfig,
  fetchSnapshot: fetchFoodSnapshot,
});
