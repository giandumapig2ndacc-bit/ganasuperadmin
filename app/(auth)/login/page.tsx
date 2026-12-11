"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
import { PillButton } from "@/components/ui/PillButton";
import { createClient } from "@/lib/supabase/client";

const DEMO_ACCOUNTS = [
  { label: "Super Admin (Alex)", email: "alex@systemdesign.io" },
  { label: "Food Mfg Admin (Maya)", email: "maya@foodmfg.com" },
  { label: "Hardware Admin (Daniel)", email: "daniel@hardwaresvc.com" },
  { label: "Toyota Admin (Priya)", email: "priya@toyotadealer.com" },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("alex@systemdesign.io");
  const [password, setPassword] = useState("SuperAdmin123!");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const supabase = createClient();
    const { data, error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (authError || !data.user) {
      setError(authError?.message ?? "Invalid email or password.");
      setLoading(false);
      return;
    }

    const role = data.user.app_metadata?.role;
    if (role === "super_admin") {
      router.push("/dashboard");
      router.refresh();
      return;
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("organizations(slug)")
      .eq("id", data.user.id)
      .single();

    const orgData = profile?.organizations as unknown as { slug: string } | null;
    router.push(orgData?.slug ? `/orgs/${orgData.slug}` : "/dashboard");
    router.refresh();
  }

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col overflow-hidden bg-[#F5F1E8] lg:flex-row">
      {/* Fixed Warm Ambient Light + Paper Grain */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            "radial-gradient(circle at 15% 25%, rgba(184,107,17,0.09), transparent 44%), radial-gradient(circle at 85% 80%, rgba(27,107,82,0.06), transparent 44%)",
        }}
      >
        <div className="bg-paper-grain absolute inset-0 opacity-[0.03]" />
      </div>

      {/* Left Editorial Story Half */}
      <section className="relative z-10 flex w-full shrink-0 flex-col justify-between gap-14 border-b border-[#161412]/[0.07] p-8 sm:p-14 lg:w-[52%] lg:border-b-0 lg:border-r lg:p-[72px]">
        <div className="animate-reveal flex items-center gap-3.5">
          <div className="flex size-[44px] shrink-0 items-center justify-center rounded-full bg-[#161412] text-[#F5A524]">
            <span className="text-[16px] font-bold tracking-tight">SD</span>
          </div>
          <span className="font-serif text-[22px] font-medium tracking-[-0.02em] text-[#161412]">
            System Design
          </span>
        </div>

        <div className="animate-reveal flex flex-col gap-6" style={{ animationDelay: "90ms" }}>
          <span className="w-fit rounded-full bg-[#EFE8DA] px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#B86B11] ring-1 ring-[#161412]/[0.08]">
            Operations command center
          </span>
          <h1 className="max-w-[540px] font-serif text-[42px] font-normal leading-[1.03] tracking-[-0.03em] text-[#161412] sm:text-[54px] lg:text-[62px]">
            One clear view across{" "}
            <em className="italic text-[#B86B11]">every organization.</em>
          </h1>
          <p className="max-w-[430px] text-[15px] font-normal leading-[1.7] text-[#5F5950]">
            Monitor revenue, operations, teams, and deal flow from a single multi-organization
            workspace built for clarity.
          </p>
        </div>

        <div className="animate-reveal flex items-center gap-3" style={{ animationDelay: "160ms" }}>
          <span className="size-2 rounded-full bg-[#1B6B52]" />
          <p className="font-mono text-[11px] text-[#5F5950]">
            Enterprise access • Encrypted session
          </p>
        </div>
      </section>

      {/* Right Z-Axis Cascade Sign-In Stage */}
      <section className="relative z-10 flex flex-1 flex-col items-center justify-center bg-[#EAE3D5]/55 px-4 py-14 sm:px-8">
        <div className="relative w-full max-w-[440px]">
          {/* Z-Axis Cascade Backplate (desktop only) */}
          <div
            aria-hidden="true"
            className="hidden md:block absolute -inset-2 -rotate-2 rounded-[30px] bg-[#161412]/[0.05] ring-1 ring-[#161412]/[0.08]"
          />

          <DoubleBezel
            className="animate-reveal relative w-full"
            style={{ animationDelay: "120ms" }}
            innerClassName="p-7 sm:p-9"
          >
            <div className="mb-7 flex flex-col gap-2">
              <span className="w-fit rounded-full bg-[#F2ECE0] px-3 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#5F5950] ring-1 ring-[#161412]/[0.07]">
                Workspace auth
              </span>
              <h2 className="font-serif text-[32px] font-normal leading-tight tracking-[-0.02em] text-[#161412]">
                Welcome back
              </h2>
              <p className="text-[13px] font-normal text-[#5F5950]">
                Sign in to your Super Admin workspace
              </p>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-6">
              <div className="flex flex-col gap-4">
                <label htmlFor="login-email" className="flex flex-col gap-2">
                  <span className="text-[11px] font-medium text-[#5F5950]">Email address</span>
                  <div className="flex h-[46px] items-center gap-2.5 rounded-[14px] bg-[#F5F1E8] px-3.5 ring-1 ring-[#161412]/[0.1] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] focus-within:bg-[#FFFDF9] focus-within:ring-[#B86B11]">
                    <img
                      src="/icons/mail.svg"
                      alt=""
                      width={15}
                      height={15}
                      className="shrink-0 brightness-[0.25]"
                    />
                    <input
                      id="login-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="alex@systemdesign.io"
                      className="w-full bg-transparent text-[13px] text-[#161412] placeholder-[#8B8378] focus:outline-none"
                    />
                  </div>
                </label>

                <label htmlFor="login-password" className="flex flex-col gap-2">
                  <span className="text-[11px] font-medium text-[#5F5950]">Password</span>
                  <div className="flex h-[46px] items-center gap-2.5 rounded-[14px] bg-[#F5F1E8] px-3.5 ring-1 ring-[#161412]/[0.1] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] focus-within:bg-[#FFFDF9] focus-within:ring-[#B86B11]">
                    <img
                      src="/icons/lock.svg"
                      alt=""
                      width={15}
                      height={15}
                      className="shrink-0 brightness-[0.25]"
                    />
                    <input
                      id="login-password"
                      name="password"
                      type="password"
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full bg-transparent text-[13px] text-[#161412] placeholder-[#8B8378] focus:outline-none"
                    />
                  </div>
                </label>
              </div>

              {error && (
                <p className="rounded-[12px] bg-red-50 px-3.5 py-2.5 text-[12px] text-red-800 ring-1 ring-red-300">
                  {error}
                </p>
              )}

              <div>
                <PillButton type="submit" disabled={loading}>
                  {loading ? "Signing In..." : "Sign In"}
                </PillButton>
              </div>
            </form>
          </DoubleBezel>
        </div>

        {/* Role Quick-Fill Pills */}
        <div
          className="animate-reveal mt-6 flex w-full max-w-[440px] flex-wrap items-center justify-center gap-2"
          style={{ animationDelay: "200ms" }}
        >
          {DEMO_ACCOUNTS.map((acc) => {
            const selected = email === acc.email;
            return (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword("SuperAdmin123!");
                  setError(null);
                }}
                className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[11px] font-medium transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.97] ${
                  selected
                    ? "bg-[#161412] text-[#F5F1E8]"
                    : "bg-[#FFFDF9] text-[#5F5950] ring-1 ring-[#161412]/[0.09] hover:text-[#161412]"
                }`}
              >
                {acc.label}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
