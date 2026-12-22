"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
import { PillButton } from "@/components/ui/PillButton";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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

    if (data.user.app_metadata?.role !== "super_admin") {
      await supabase.auth.signOut();
      setError("Access restricted to Super Admin accounts only.");
      setLoading(false);
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col overflow-hidden bg-[#050a14] lg:flex-row">
      {/* Fixed Ambient Radial Glow + Subtle Grain */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            "radial-gradient(circle at 12% 40%, rgba(245,165,36,0.07), transparent 42%), radial-gradient(circle at 75% 88%, rgba(96,165,250,0.06), transparent 40%)",
        }}
      >
        <div className="bg-grain-fixed absolute inset-0 opacity-[0.025]" />
      </div>

      {/* Left Editorial Split Brand Story */}
      <section className="relative z-10 flex w-full shrink-0 flex-col justify-between gap-7 border-b border-white/[0.06] bg-[#08101e]/75 p-6 sm:gap-10 sm:p-10 lg:w-[54%] lg:gap-12 lg:border-b-0 lg:border-r lg:p-[72px]">
        <div className="animate-reveal flex items-center gap-[14px]">
          <div className="flex size-[44px] shrink-0 items-center justify-center rounded-[12px] bg-[#f5a524] shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]">
            <span className="text-[20px] font-extrabold leading-none text-[#07101f]">G</span>
          </div>
          <div className="flex flex-col gap-[2px]">
            <span className="text-[20px] font-bold tracking-[0.02em] text-[#f4f7fb]">GANA</span>
            <span className="text-[9.5px] font-semibold uppercase tracking-[0.22em] text-[#f5a524]">
              Super admin
            </span>
          </div>
        </div>

        <div className="animate-reveal flex flex-col gap-4 sm:gap-6" style={{ animationDelay: "90ms" }}>
          <span className="w-fit rounded-full bg-[#2e200f] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f5a524] ring-1 ring-[#f5a524]/30">
            Super Admin Portal
          </span>
          <h1 className="max-w-[540px] text-[30px] font-semibold leading-[1.1] tracking-[-0.03em] text-[#f4f7fb] sm:text-[44px] lg:text-[52px]">
            One clear view across every business.
          </h1>
          <p className="max-w-[440px] text-[14px] font-normal leading-[1.6] text-[#91a0b7] sm:text-[15px] sm:leading-[1.65]">
            Monitor sales, orders, products, and teams from one secure GANA dashboard.
          </p>
        </div>

        <div className="animate-reveal flex items-center gap-3" style={{ animationDelay: "160ms" }}>
          <span className="size-2 rounded-full bg-[#32d583]" />
          <p className="font-mono text-[11px] text-[#607089]">
            Super Admin access • Secure session
          </p>
        </div>
      </section>

      {/* Right Machined Double-Bezel Sign-In Stage */}
      <section className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 py-12 sm:px-8">
        <DoubleBezel
          className="animate-reveal w-full max-w-[440px]"
          style={{ animationDelay: "120ms" }}
          innerClassName="p-7 sm:p-9"
        >
          <div className="mb-7 flex flex-col gap-2">
            <span className="w-fit rounded-full bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.18em] text-[#91a0b7] ring-1 ring-white/[0.08]">
              Admin Sign In
            </span>
            <h2 className="text-[28px] font-semibold tracking-[-0.02em] text-[#f4f7fb]">
              Welcome back
            </h2>
            <p className="text-[13px] font-normal text-[#91a0b7]">
              Sign in to your GANA Super Admin account
            </p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            <div className="flex flex-col gap-4">
              <label htmlFor="login-email" className="flex flex-col gap-2">
                <span className="text-[11px] font-medium text-[#91a0b7]">Email address</span>
                <div className="flex h-[46px] items-center gap-2.5 rounded-[12px] bg-[#050a14] px-3.5 ring-1 ring-white/[0.08] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] focus-within:ring-[#f5a524]/60">
                  <img src="/icons/mail.svg" alt="" width={15} height={15} className="shrink-0" />
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@company.com"
                    className="w-full bg-transparent text-[13px] text-[#f4f7fb] placeholder-[#607089] focus:outline-none"
                  />
                </div>
              </label>

              <label htmlFor="login-password" className="flex flex-col gap-2">
                <span className="text-[11px] font-medium text-[#91a0b7]">Password</span>
                <div className="flex h-[46px] items-center gap-2.5 rounded-[12px] bg-[#050a14] px-3.5 ring-1 ring-white/[0.08] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] focus-within:ring-[#f5a524]/60">
                  <img src="/icons/lock.svg" alt="" width={15} height={15} className="shrink-0" />
                  <input
                    id="login-password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full bg-transparent text-[13px] text-[#f4f7fb] placeholder-[#607089] focus:outline-none"
                  />
                </div>
              </label>
            </div>

            {error && (
              <p className="rounded-[12px] bg-red-500/10 px-3.5 py-2.5 text-[12px] text-red-300 ring-1 ring-red-500/30">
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
      </section>
    </div>
  );
}
