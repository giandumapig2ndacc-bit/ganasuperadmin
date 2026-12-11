import { redirect } from "next/navigation";

// Authenticated visitors are routed by proxy.ts; fallback sends direct hits to /login.
export default function HomePage() {
  redirect("/login");
}
