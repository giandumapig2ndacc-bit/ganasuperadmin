"use client";

import { useState, useTransition } from "react";
import { createOrganizationAction, toggleOrganizationStatusAction } from "@/app/actions";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
import { ModalShell } from "@/components/ui/ModalShell";
import { PillButton } from "@/components/ui/PillButton";
import { useToast } from "@/components/ui/ToastProvider";
import { useWorkspaceRealtime } from "@/components/ui/useWorkspaceRealtime";
import { getLiveFeedMeta } from "@/lib/routing";
import type { ToyotaLiveResult } from "@/lib/toyota-metrics";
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

interface OrganizationsClientProps {
  organizations: Organization[];
  initialToyotaLive: ToyotaLiveResult;
  initialHardwareLive: ToyotaLiveResult;
  initialFoodLive: ToyotaLiveResult;
}

export function OrganizationsClient({
  organizations,
  initialToyotaLive,
  initialHardwareLive,
  initialFoodLive,
}: OrganizationsClientProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const { pushToast } = useToast();
  useWorkspaceRealtime(["organizations"]);

  function getLiveRowMeta(slug: string) {
    const meta = getLiveFeedMeta(slug);
    if (!meta) return null;
    const feedBySlug: Record<string, ToyotaLiveResult> = {
      "toyota-dealership": initialToyotaLive,
      "hardware-services": initialHardwareLive,
      "the-hungry-moon": initialFoodLive,
    };
    const feed = feedBySlug[slug];
    if (!feed) return null;
    const isCached = Boolean(feed.stale && feed.snapshot);
    const connected = Boolean(feed.connected) && !isCached;
    return {
      connected,
      statusLabel: connected ? "LIVE" : isCached ? "CACHED" : "OFFLINE",
      adminUrl: feed.adminUrl,
      adminLabel: meta.shortAdminLabel,
    };
  }

  const activeCount = organizations.filter((o) => o.status === "ACTIVE").length;
  const liveFeeds = organizations
    .map((o) => getLiveRowMeta(o.slug))
    .filter((m): m is NonNullable<ReturnType<typeof getLiveRowMeta>> => m !== null);
  const liveConnectedCount = liveFeeds.filter((m) => m.connected).length;

  function handleCreate(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await createOrganizationAction(formData);
      if (!res.ok) {
        setError(res.error ?? "Could not create business.");
        return;
      }
      setModalOpen(false);
      pushToast("Business added");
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
            Business directory
          </span>
          <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-[#f4f7fb] sm:text-[34px]">
            Businesses
          </h1>
          <p className="text-[14px] font-normal text-[#91a0b7]">
            Manage businesses, managers, and access
          </p>
        </div>

        <PillButton
          icon="plus"
          className="w-full sm:w-auto"
          onClick={() => {
            setError(null);
            setModalOpen(true);
          }}
        >
          Add Business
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
            Active businesses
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
            Business managers
          </p>
        </DoubleBezel>

        <DoubleBezel
          style={{ animationDelay: "160ms" }}
          className="animate-reveal sm:col-span-3"
          innerClassName="flex flex-col gap-1.5 p-5"
        >
          <p
            className={`font-mono text-[28px] font-semibold tabular-nums ${
              liveFeeds.length > 0 && liveConnectedCount === liveFeeds.length
                ? "text-[#32d583]"
                : "text-[#f5a524]"
            }`}
          >
            {liveConnectedCount}/{liveFeeds.length}
          </p>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#91a0b7]">
            Live feeds online
          </p>
        </DoubleBezel>
      </section>

      <section className="flex flex-col gap-3.5">
        {organizations.map((org, idx) => {
          const liveMeta = getLiveRowMeta(org.slug);
          return (
            <DoubleBezel
              key={org.id}
              style={{ animationDelay: `${200 + idx * 55}ms` }}
              className="animate-reveal min-w-0 transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:-translate-y-0.5"
              innerClassName="grid grid-cols-1 gap-4 p-5 md:grid-cols-[auto_minmax(0,1fr)_auto] xl:grid-cols-[auto_250px_minmax(190px,1fr)_auto_auto] md:items-center"
            >
              <div className="flex items-center gap-3.5 md:contents">
                <div className="flex size-[46px] shrink-0 items-center justify-center rounded-[14px] bg-[#2e200f] ring-1 ring-[#f5a524]/25">
                  <img src={getOrgRowIcon(org.icon_key)} alt="" width={20} height={20} />
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[15px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
                      {org.name}
                    </p>
                    {liveMeta && (
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.12em] ring-1 ${
                          liveMeta.connected
                            ? "bg-[#0f2f25] text-[#32d583] ring-[#32d583]/30"
                            : "bg-[#2e200f] text-[#f5a524] ring-[#f5a524]/30"
                        }`}
                      >
                        {liveMeta.statusLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-[11.5px] font-normal text-[#91a0b7]">{org.tagline}</p>
                </div>
              </div>

              <div className="flex min-w-0 flex-col gap-1 md:col-start-2 xl:col-start-auto">
                <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[#607089]">
                  Manager
                </p>
                <p className="truncate text-[12.5px] font-medium text-[#f4f7fb]">{org.admin_name}</p>
                <p className="truncate font-mono text-[10.5px] text-[#91a0b7]">{org.admin_email}</p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 md:col-start-3 md:row-start-1 md:justify-end xl:col-start-auto xl:row-start-auto xl:contents">
                <button
                  type="button"
                  onClick={() => handleToggleStatus(org)}
                  disabled={isPending}
                  title="Click to toggle business status"
                  className={`w-fit cursor-pointer rounded-full px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:opacity-85 active:scale-[0.97] ${
                    org.status === "ACTIVE"
                      ? "bg-[#0f2f25] text-[#32d583] ring-1 ring-[#32d583]/25"
                      : "bg-[#132138] text-[#91a0b7] ring-1 ring-white/[0.08]"
                  }`}
                >
                  {org.status}
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  {liveMeta?.adminUrl && (
                    <a
                      href={liveMeta.adminUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[#2e200f] px-3.5 py-2 text-[11.5px] font-semibold text-[#f5a524] ring-1 ring-[#f5a524]/30 transition-colors hover:bg-[#3b2913]"
                    >
                      <span>{liveMeta.adminLabel}</span>
                      <span aria-hidden="true">↗</span>
                    </a>
                  )}
                  <PillButton href={`/orgs/${org.slug}`} variant="secondary">
                    Open Dashboard
                  </PillButton>
                </div>
              </div>
            </DoubleBezel>
          );
        })}
      </section>

      <ModalShell
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        eyebrow="New Business"
        title="Add Business"
        maxWidthClass="max-w-[490px]"
      >
        <form action={handleCreate} className="flex flex-col gap-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#91a0b7]">Business name</span>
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
              <span className="text-[11px] font-medium text-[#91a0b7]">Manager name</span>
              <input
                name="admin_name"
                required
                placeholder="Elena Cruz"
                className="h-[42px] rounded-[12px] bg-[#050a14] px-3 text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#91a0b7]">Manager email</span>
              <input
                name="admin_email"
                type="email"
                required
                placeholder="elena@logistics.io"
                className="h-[42px] rounded-[12px] bg-[#050a14] px-3 text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#91a0b7]">Revenue (₱)</span>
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
              <span className="text-[11px] font-medium text-[#91a0b7]">Completed orders</span>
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
              {isPending ? "Creating..." : "Create Business"}
            </PillButton>
          </div>
        </form>
      </ModalShell>
    </>
  );
}
