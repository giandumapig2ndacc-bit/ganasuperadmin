"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { createOrganizationAction, toggleOrganizationStatusAction } from "@/app/actions";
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
    });
  }

  function handleToggleStatus(org: Organization) {
    const nextStatus = org.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    startTransition(async () => {
      await toggleOrganizationStatusAction(org.id, nextStatus);
    });
  }

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-[6px]">
          <h1 className="text-[30px] font-normal leading-tight text-[#f4f7fb]">Organizations</h1>
          <p className="text-[14px] font-normal text-[#91a0b7]">
            Manage operating companies, admins, and access
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setModalOpen(true);
          }}
          className="cursor-pointer rounded-[10px] border border-[#f5a524] bg-[#f5a524] px-[16px] py-[10px] text-[12px] font-bold text-[#07101f] transition-opacity hover:opacity-90"
        >
          + Add Organization
        </button>
      </header>

      <section className="grid grid-cols-1 gap-[14px] sm:grid-cols-3">
        <div className="flex flex-col gap-[5px] rounded-[14px] border border-[#253650] bg-[#0e1a2d] p-[18px]">
          <p className="text-[24px] font-normal text-[#f4f7fb]">{activeCount}</p>
          <p className="text-[11px] font-normal text-[#91a0b7]">Active organizations</p>
        </div>
        <div className="flex flex-col gap-[5px] rounded-[14px] border border-[#253650] bg-[#0e1a2d] p-[18px]">
          <p className="text-[24px] font-normal text-[#f4f7fb]">{organizations.length}</p>
          <p className="text-[11px] font-normal text-[#91a0b7]">Organization admins</p>
        </div>
        <div className="flex flex-col gap-[5px] rounded-[14px] border border-[#253650] bg-[#0e1a2d] p-[18px]">
          <p className="text-[24px] font-normal text-[#f4f7fb]">99.9%</p>
          <p className="text-[11px] font-normal text-[#91a0b7]">Platform uptime</p>
        </div>
      </section>

      <section className="flex flex-col gap-[12px]">
        {organizations.map((org) => (
          <div
            key={org.id}
            className="flex flex-wrap items-center gap-[20px] rounded-[14px] border border-[#253650] bg-[#0e1a2d] p-[20px]"
          >
            <div className="flex size-[44px] shrink-0 items-center justify-center rounded-[10px] bg-[#3b2a14]">
              <img src={getOrgRowIcon(org.icon_key)} alt="" width={20} height={20} />
            </div>

            <div className="flex w-full flex-col gap-[5px] sm:w-[260px]">
              <p className="text-[15px] font-bold text-[#f4f7fb]">{org.name}</p>
              <p className="text-[11px] font-normal text-[#91a0b7]">{org.tagline}</p>
            </div>

            <div className="flex min-w-[180px] flex-1 flex-col gap-[5px]">
              <p className="text-[9px] font-normal uppercase text-[#607089]">Admin</p>
              <p className="text-[12px] font-normal text-[#f4f7fb]">{org.admin_name}</p>
              <p className="text-[10px] font-normal text-[#91a0b7]">{org.admin_email}</p>
            </div>

            <button
              type="button"
              onClick={() => handleToggleStatus(org)}
              disabled={isPending}
              title="Click to toggle organization status"
              className={`cursor-pointer rounded-full px-[9px] py-[5px] text-[10px] font-bold uppercase transition-opacity hover:opacity-80 ${
                org.status === "ACTIVE"
                  ? "bg-[#12382d] text-[#32d583]"
                  : "bg-[#182940] text-[#91a0b7]"
              }`}
            >
              {org.status}
            </button>

            <Link
              href={`/orgs/${org.slug}`}
              className="rounded-[10px] border border-[#253650] bg-[#132238] px-[16px] py-[10px] text-[12px] font-bold text-[#f4f7fb] transition-colors hover:border-[#f5a524]"
            >
              Open Dashboard
            </Link>
          </div>
        ))}
      </section>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-[480px] rounded-[16px] border border-[#253650] bg-[#0e1a2d] p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[18px] font-bold text-[#f4f7fb]">Add Organization</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="cursor-pointer text-[#91a0b7] hover:text-[#f4f7fb]"
              >
                ✕
              </button>
            </div>

            <form action={handleCreate} className="flex flex-col gap-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-[#91a0b7]">Organization name</span>
                  <input
                    name="name"
                    required
                    placeholder="Logistics Express"
                    className="h-[40px] rounded-[10px] border border-[#253650] bg-[#07101f] px-3 text-[13px] text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-[#91a0b7]">Industry icon</span>
                  <select
                    name="icon_key"
                    defaultValue="building"
                    className="h-[40px] rounded-[10px] border border-[#253650] bg-[#07101f] px-3 text-[13px] text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
                  >
                    <option value="building">Enterprise</option>
                    <option value="factory">Manufacturing</option>
                    <option value="wrench">Field Services</option>
                    <option value="car">Automotive</option>
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] text-[#91a0b7]">Tagline / sector</span>
                <input
                  name="tagline"
                  required
                  placeholder="Regional cold-chain distribution"
                  className="h-[40px] rounded-[10px] border border-[#253650] bg-[#07101f] px-3 text-[13px] text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-[#91a0b7]">Admin name</span>
                  <input
                    name="admin_name"
                    required
                    placeholder="Elena Cruz"
                    className="h-[40px] rounded-[10px] border border-[#253650] bg-[#07101f] px-3 text-[13px] text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-[#91a0b7]">Admin email</span>
                  <input
                    name="admin_email"
                    type="email"
                    required
                    placeholder="elena@logistics.io"
                    className="h-[40px] rounded-[10px] border border-[#253650] bg-[#07101f] px-3 text-[13px] text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-[#91a0b7]">Revenue ($)</span>
                  <input
                    name="revenue_dollars"
                    type="number"
                    min={0}
                    defaultValue={540000}
                    className="h-[40px] rounded-[10px] border border-[#253650] bg-[#07101f] px-3 text-[13px] text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-[#91a0b7]">Customers</span>
                  <input
                    name="customers_count"
                    type="number"
                    min={0}
                    defaultValue={64}
                    className="h-[40px] rounded-[10px] border border-[#253650] bg-[#07101f] px-3 text-[13px] text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-[#91a0b7]">Closed deals</span>
                  <input
                    name="closed_deals_count"
                    type="number"
                    min={0}
                    defaultValue={18}
                    className="h-[40px] rounded-[10px] border border-[#253650] bg-[#07101f] px-3 text-[13px] text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
                  />
                </label>
              </div>

              {error && (
                <p className="rounded-[8px] border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
                  {error}
                </p>
              )}

              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="cursor-pointer rounded-[10px] border border-[#253650] bg-[#132238] px-4 py-2 text-[12px] font-bold text-[#f4f7fb]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="cursor-pointer rounded-[10px] bg-[#f5a524] px-4 py-2 text-[12px] font-bold text-[#07101f] disabled:opacity-60"
                >
                  {isPending ? "Creating..." : "Create Organization"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
