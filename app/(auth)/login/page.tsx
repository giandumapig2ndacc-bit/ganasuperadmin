"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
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
    <div className="flex min-h-screen w-full flex-col bg-[#07101f] lg:flex-row">
      {/* Left Brand Story Panel */}
      <section className="flex w-full shrink-0 flex-col justify-between gap-12 bg-[#0a1425] p-8 sm:p-12 lg:w-[620px] lg:p-[72px]">
        <div className="flex items-center gap-[14px]">
          <div className="flex size-[44px] shrink-0 items-center justify-center rounded-[10px] bg-[#f5a524]">
            <span className="text-[19px] font-extrabold leading-none text-[#07101f]">SD</span>
          </div>
          <span className="text-[20px] font-normal text-[#f4f7fb]">System Design</span>
        </div>

        <div className="flex flex-col gap-[20px]">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#f5a524]">
            Operations command center
          </p>
          <h1 className="text-[34px] font-normal leading-[1.12] text-[#f4f7fb] sm:text-[44px]">
            One clear view across every organization.
          </h1>
          <p className="max-w-[430px] text-[15px] font-normal leading-[1.6] text-[#91a0b7]">
            Monitor revenue, operations, teams, and deal flow from a secure multi-organization
            workspace.
          </p>
        </div>

        <p className="text-[11px] font-normal text-[#607089]">
          Enterprise access • Encrypted session
        </p>
      </section>

      {/* Right Sign-In Area */}
      <section className="flex flex-1 flex-col items-center justify-center px-4 py-12">
        <div className="w-full max-w-[430px] rounded-[18px] border border-[#253650] bg-[#0e1a2d] p-[28px] sm:p-[36px]">
          <div className="mb-[22px] flex flex-col gap-[8px]">
            <h2 className="text-[28px] font-normal leading-tight text-[#f4f7fb]">Welcome back</h2>
            <p className="text-[13px] font-normal text-[#91a0b7]">
              Sign in to your Super Admin workspace
            </p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-[22px]">
            <div className="flex flex-col gap-[16px]">
              <label className="flex flex-col gap-[7px]">
                <span className="text-[11px] font-normal text-[#91a0b7]">Email address</span>
                <div className="flex h-[46px] items-center gap-[10px] rounded-[10px] border border-[#253650] bg-[#07101f] px-[14px] focus-within:border-[#f5a524]">
                  <img src="/icons/mail.svg" alt="" width={15} height={15} className="shrink-0" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="alex@systemdesign.io"
                    className="w-full bg-transparent text-[13px] text-[#f4f7fb] placeholder-[#607089] focus:outline-none"
                  />
                </div>
              </label>

              <label className="flex flex-col gap-[7px]">
                <span className="text-[11px] font-normal text-[#91a0b7]">Password</span>
                <div className="flex h-[46px] items-center gap-[10px] rounded-[10px] border border-[#253650] bg-[#07101f] px-[14px] focus-within:border-[#f5a524]">
                  <img src="/icons/lock.svg" alt="" width={15} height={15} className="shrink-0" />
                  <input
                    type="password"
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
              <p className="rounded-[8px] border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
                {error}
              </p>
            )}

            <div>
              <button
                type="submit"
                disabled={loading}
                className="cursor-pointer rounded-[10px] border border-[#f5a524] bg-[#f5a524] px-[16px] py-[10px] text-[12px] font-bold text-[#07101f] transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {loading ? "Signing In..." : "Sign In"}
              </button>
            </div>
          </form>
        </div>

        {/* Subtle Demo Role Switcher for Testing Super Admin & Org Admins */}
        <div className="mt-5 flex w-full max-w-[430px] flex-wrap items-center justify-center gap-2">
          {DEMO_ACCOUNTS.map((acc) => (
            <button
              key={acc.email}
              type="button"
              onClick={() => {
                setEmail(acc.email);
                setPassword("SuperAdmin123!");
                setError(null);
              }}
              className="cursor-pointer rounded-[8px] border border-[#253650] bg-[#0a1425] px-2.5 py-1 text-[11px] text-[#91a0b7] transition-colors hover:border-[#f5a524] hover:text-[#f4f7fb]"
            >
              {acc.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
