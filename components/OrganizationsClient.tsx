"use client";

import { useState, useTransition } from "react";
import { createOrganizationAction, toggleOrganizationStatusAction } from "@/app/actions";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
import { ModalShell } from "@/components/ui/ModalShell";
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
        <div className="flex flex-col gap-3">
          <span className="w-fit rounded-full bg-[#EFE8DA] px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#B86B11] ring-1 ring-[#161412]/[0.08]">
            Company directory
          </span>
          <h1 className="font-serif text-[38px] font-normal leading-[1.04] tracking-[-0.03em] text-[#161412] sm:text-[50px]">
            Operating <em className="italic text-[#B86B11]">Organizations</em>
          </h1>
          <p className="text-[14px] font-normal text-[#5F5950]">
            Manage operating companies, admins, and access
          </p>
        </div>

        <PillButton
          icon="plus"
          variant="primary"
          onClick={() => {
            setError(null);
            setModalOpen(true);
          }}
        >
          Add Organization
        </PillButton>
      </header>

      <section className="grid grid-cols-1 gap-5 sm:grid-cols-12">
        <DoubleBezel
          style={{ animationDelay: "60ms" }}
          className="animate-reveal sm:col-span-5"
          tone="espresso"
          innerClassName="flex flex-col justify-between gap-2 p-6"
        >
          <p className="font-mono text-[32px] font-semibold tabular-nums text-[#F5F1E8]">
            {activeCount}
          </p>
          <p className="text-[10.5px] font-medium uppercase tracking-[0.18em] text-[#C9C1B4]">
            Active organizations
          </p>
        </DoubleBezel>

        <DoubleBezel
          style={{ animationDelay: "110ms" }}
          className="animate-reveal sm:col-span-4"
          innerClassName="flex flex-col justify-between gap-2 p-6"
        >
          <p className="font-mono text-[32px] font-semibold tabular-nums text-[#161412]">
            {organizations.length}
          </p>
          <p className="text-[10.5px] font-medium uppercase tracking-[0.18em] text-[#5F5950]">
            Organization admins
          </p>
        </DoubleBezel>

        <DoubleBezel
          style={{ animationDelay: "160ms" }}
          className="animate-reveal sm:col-span-3"
          innerClassName="flex flex-col justify-between gap-2 p-6"
        >
          <p className="font-mono text-[32px] font-semibold tabular-nums text-[#1B6B52]">
            99.9%
          </p>
          <p className="text-[10.5px] font-medium uppercase tracking-[0.18em] text-[#5F5950]">
            Platform uptime
          </p>
        </DoubleBezel>
      </section>

      <section className="flex flex-col gap-4">
        {organizations.map((org, idx) => (
          <DoubleBezel
            key={org.id}
            style={{ animationDelay: `${200 + idx * 55}ms` }}
            className="animate-reveal transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-0.5"
            innerClassName="flex flex-wrap items-center gap-5 p-5 sm:p-6"
          >
            <div className="flex size-[48px] shrink-0 items-center justify-center rounded-full bg-[#161412] ring-1 ring-[#F5A524]/30">
              <img src={getOrgRowIcon(org.icon_key)} alt="" width={20} height={20} />
            </div>

            <div className="flex w-full flex-col gap-1 sm:w-[255px]">
              <p className="font-serif text-[21px] font-normal leading-tight text-[#161412]">
                {org.name}
              </p>
              <p className="text-[12px] font-normal text-[#5F5950]">{org.tagline}</p>
            </div>

            <div className="flex min-w-[190px] flex-1 flex-col gap-1">
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#8B8378]">
                Admin
              </p>
              <p className="text-[13px] font-medium text-[#161412]">{org.admin_name}</p>
              <p className="font-mono text-[11px] text-[#5F5950]">{org.admin_email}</p>
            </div>

            <button
              type="button"
              onClick={() => handleToggleStatus(org)}
              disabled={isPending}
              title="Click to toggle organization status"
              className={`cursor-pointer rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:opacity-85 active:scale-[0.97] ${
                org.status === "ACTIVE"
                  ? "bg-[#E7F3EE] text-[#1B6B52] ring-1 ring-[#1B6B52]/20"
                  : "bg-[#EAE3D5] text-[#5F5950] ring-1 ring-[#161412]/[0.08]"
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

      <ModalShell
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        eyebrow="New Tenant"
        title="Add Organization"
        maxWidthClass="max-w-[490px]"
      >
        <form action={handleCreate} className="flex flex-col gap-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#5F5950]">Organization name</span>
              <input
                name="name"
                required
                placeholder="Logistics Express"
                className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#5F5950]">Industry icon</span>
              <select
                name="icon_key"
                defaultValue="building"
                className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
              >
                <option value="building">Enterprise</option>
                <option value="factory">Manufacturing</option>
                <option value="wrench">Field Services</option>
                <option value="car">Automotive</option>
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-[#5F5950]">Tagline / sector</span>
            <input
              name="tagline"
              required
              placeholder="Regional cold-chain distribution"
              className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#5F5950]">Admin name</span>
              <input
                name="admin_name"
                required
                placeholder="Elena Cruz"
                className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#5F5950]">Admin email</span>
              <input
                name="admin_email"
                type="email"
                required
                placeholder="elena@logistics.io"
                className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#5F5950]">Revenue ($)</span>
              <input
                name="revenue_dollars"
                type="number"
                min={0}
                defaultValue={540000}
                className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 font-mono text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#5F5950]">Customers</span>
              <input
                name="customers_count"
                type="number"
                min={0}
                defaultValue={64}
                className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 font-mono text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#5F5950]">Closed deals</span>
              <input
                name="closed_deals_count"
                type="number"
                min={0}
                defaultValue={18}
                className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 font-mono text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
              />
            </label>
          </div>

          {error && (
            <p className="rounded-[12px] bg-red-50 px-3 py-2 text-[12px] text-red-800 ring-1 ring-red-300">
              {error}
            </p>
          )}

          <div className="mt-3 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="cursor-pointer rounded-full bg-[#F2ECE0] px-4 py-2 text-[12px] font-medium text-[#161412] ring-1 ring-[#161412]/[0.1] transition-colors hover:bg-[#EAE3D5]"
            >
              Cancel
            </button>
            <PillButton type="submit" disabled={isPending} icon="plus">
              {isPending ? "Creating..." : "Create Organization"}
            </PillButton>
          </div>
        </form>
      </ModalShell>
    </>
  );
}
