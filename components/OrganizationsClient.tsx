"use client";

import { useEffect, useState, useTransition } from "react";
import { createOrganizationAction, toggleOrganizationStatusAction } from "@/app/actions";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
import { PillButton } from "@/components/ui/PillButton";
import { useToast } from "@/components/ui/ToastProvider";
import type { IconKey, Organization } from "@/lib/types";

function getOrgRowIcon(iconKey: IconKey): string {
  switch (iconKey) {
    case "factory":
      return "/icons/factory-amber.svg";
    case "wrench":
      return "/icons/wrench-amber.svg";
    case "car":
      return "/icons/car-amber.svg";
    default:
      return "/icons/building-amber.svg";
  }
}

export function OrganizationsClient({ organizations }: { organizations: Organization[] }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const { pushToast } = useToast();

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  const activeCount = organizations.filter((o) => o.status === "ACTIVE").length;

  function handleCreate(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await createOrganizationAction(formData);
      if (!res.ok) {
        setError(res.error ?? "Could not create organization.");
        return;
      }
      setModalOpen(false);
      pushToast("Organization created");
    });
  }

  function handleToggleStatus(org: Organization) {
    const nextStatus = org.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    startTransition(async () => {
      const res = await toggleOrganizationStatusAction(org.id, nextStatus);
      if (res.ok) {
        pushToast(`${org.name} marked ${nextStatus}`);
      } else {
        pushToast(res.error ?? "Status update failed", "error");
      }
    });
  }

  return (
    <>
      <header className="animate-reveal flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <span className="w-fit rounded-full bg-[#2e200f] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f5a524] ring-1 ring-[#f5a524]/25">
            Company directory
          </span>
          <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-[#f4f7fb] sm:text-[34px]">
            Organizations
          </h1>
          <p className="text-[14px] font-normal text-[#91a0b7]">
            Manage operating companies, admins, and access
          </p>
        </div>

        <PillButton
          icon="plus"
          onClick={() => {
            setError(null);
            setModalOpen(true);
          }}
        >
          Add Organization
        </PillButton>
      </header>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-12">
        <DoubleBezel
          style={{ animationDelay: "60ms" }}
          className="animate-reveal sm:col-span-5"
          tone="amber"
          innerClassName="flex flex-col gap-1.5 p-5"
        >
          <p className="font-mono text-[28px] font-semibold tabular-nums text-[#f4f7fb]">
            {activeCount}
          </p>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#91a0b7]">
            Active organizations
          </p>
        </DoubleBezel>

        <DoubleBezel
          style={{ animationDelay: "110ms" }}
          className="animate-reveal sm:col-span-4"
          innerClassName="flex flex-col gap-1.5 p-5"
        >
          <p className="font-mono text-[28px] font-semibold tabular-nums text-[#f4f7fb]">
            {organizations.length}
          </p>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#91a0b7]">
            Organization admins
          </p>
        </DoubleBezel>

        <DoubleBezel
          style={{ animationDelay: "160ms" }}
          className="animate-reveal sm:col-span-3"
          innerClassName="flex flex-col gap-1.5 p-5"
        >
          <p className="font-mono text-[28px] font-semibold tabular-nums text-[#32d583]">
            99.9%
          </p>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#91a0b7]">
            Platform uptime
          </p>
        </DoubleBezel>
      </section>

      <section className="flex flex-col gap-3.5">
        {organizations.map((org, idx) => (
          <DoubleBezel
            key={org.id}
            style={{ animationDelay: `${200 + idx * 55}ms` }}
            className="animate-reveal transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-0.5"
            innerClassName="flex flex-wrap items-center gap-5 p-5"
          >
            <div className="flex size-[46px] shrink-0 items-center justify-center rounded-[14px] bg-[#2e200f] ring-1 ring-[#f5a524]/25">
              <img src={getOrgRowIcon(org.icon_key)} alt="" width={20} height={20} />
            </div>

            <div className="flex w-full flex-col gap-1 sm:w-[250px]">
              <p className="text-[15px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
                {org.name}
              </p>
              <p className="text-[11.5px] font-normal text-[#91a0b7]">{org.tagline}</p>
            </div>

            <div className="flex min-w-[190px] flex-1 flex-col gap-1">
              <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[#607089]">
                Admin
              </p>
              <p className="text-[12.5px] font-medium text-[#f4f7fb]">{org.admin_name}</p>
              <p className="font-mono text-[10.5px] text-[#91a0b7]">{org.admin_email}</p>
            </div>

            <button
              type="button"
              onClick={() => handleToggleStatus(org)}
              disabled={isPending}
              title="Click to toggle organization status"
              className={`cursor-pointer rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:opacity-85 active:scale-[0.97] ${
                org.status === "ACTIVE"
                  ? "bg-[#0f2f25] text-[#32d583] ring-1 ring-[#32d583]/25"
                  : "bg-[#132138] text-[#91a0b7] ring-1 ring-white/[0.08]"
              }`}
            >
              {org.status}
            </button>

            <PillButton href={`/orgs/${org.slug}`} variant="secondary">
              Open Dashboard
            </PillButton>
          </DoubleBezel>
        ))}
      </section>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#050a14]/80 p-4 backdrop-blur-2xl"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <DoubleBezel className="animate-reveal w-full max-w-[490px]" innerClassName="p-6 sm:p-7">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#f5a524]">
                  New Tenant
                </span>
                <h2 className="text-[19px] font-semibold text-[#f4f7fb]">Add Organization</h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="flex size-8 cursor-pointer items-center justify-center rounded-full bg-white/[0.05] text-[#91a0b7] ring-1 ring-white/[0.08] transition-colors hover:text-[#f4f7fb]"
              >
                ✕
              </button>
            </div>

            <form action={handleCreate} className="flex flex-col gap-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#91a0b7]">Organization name</span>
                  <input
                    name="name"
                    required
                    placeholder="Logistics Express"
                    className="h-[42px] rounded-[12px] bg-[#050a14] px-3 text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#91a0b7]">Industry icon</span>
                  <select
                    name="icon_key"
                    defaultValue="building"
                    className="h-[42px] rounded-[12px] bg-[#050a14] px-3 text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
                  >
                    <option value="building">Enterprise</option>
                    <option value="factory">Manufacturing</option>
                    <option value="wrench">Field Services</option>
                    <option value="car">Automotive</option>
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-[#91a0b7]">Tagline / sector</span>
                <input
                  name="tagline"
                  required
                  placeholder="Regional cold-chain distribution"
                  className="h-[42px] rounded-[12px] bg-[#050a14] px-3 text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#91a0b7]">Admin name</span>
                  <input
                    name="admin_name"
                    required
                    placeholder="Elena Cruz"
                    className="h-[42px] rounded-[12px] bg-[#050a14] px-3 text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#91a0b7]">Admin email</span>
                  <input
                    name="admin_email"
                    type="email"
                    required
                    placeholder="elena@logistics.io"
                    className="h-[42px] rounded-[12px] bg-[#050a14] px-3 text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#91a0b7]">Revenue ($)</span>
                  <input
                    name="revenue_dollars"
                    type="number"
                    min={0}
                    defaultValue={540000}
                    className="h-[42px] rounded-[12px] bg-[#050a14] px-3 font-mono text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#91a0b7]">Customers</span>
                  <input
                    name="customers_count"
                    type="number"
                    min={0}
                    defaultValue={64}
                    className="h-[42px] rounded-[12px] bg-[#050a14] px-3 font-mono text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#91a0b7]">Closed deals</span>
                  <input
                    name="closed_deals_count"
                    type="number"
                    min={0}
                    defaultValue={18}
                    className="h-[42px] rounded-[12px] bg-[#050a14] px-3 font-mono text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
                  />
                </label>
              </div>

              {error && (
                <p className="rounded-[12px] bg-red-500/10 px-3 py-2 text-[12px] text-red-300 ring-1 ring-red-500/30">
                  {error}
                </p>
              )}

              <div className="mt-3 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="cursor-pointer rounded-full bg-white/[0.05] px-4 py-2 text-[12px] font-semibold text-[#f4f7fb] ring-1 ring-white/[0.08] transition-colors hover:bg-white/[0.09]"
                >
                  Cancel
                </button>
                <PillButton type="submit" disabled={isPending} icon="plus">
                  {isPending ? "Creating..." : "Create Organization"}
                </PillButton>
              </div>
            </form>
          </DoubleBezel>
        </div>
      )}
    </>
  );
}
