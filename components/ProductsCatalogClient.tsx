"use client";

import { useMemo, useState, useTransition } from "react";
import { updateProductAvailabilityAction } from "@/app/actions";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
import { InlineEditPill } from "@/components/ui/InlineEditPill";
import { useFoodLive, useHardwareLive, useToyotaLive } from "@/components/ui/LiveSyncBadge";
import { useToast } from "@/components/ui/ToastProvider";
import { useWorkspaceRealtime } from "@/components/ui/useWorkspaceRealtime";
import type { ToyotaLiveResult } from "@/lib/toyota-metrics";
import type { Organization, Product } from "@/lib/types";

interface ProductsCatalogClientProps {
  products: Product[];
  organizations: Organization[];
  initialToyotaLive?: ToyotaLiveResult | null;
  initialHardwareLive?: ToyotaLiveResult | null;
  initialFoodLive?: ToyotaLiveResult | null;
}

export function ProductsCatalogClient({
  products,
  organizations,
  initialToyotaLive = null,
  initialHardwareLive = null,
  initialFoodLive = null,
}: ProductsCatalogClientProps) {
  const [search, setSearch] = useState("");
  const [orgFilter, setOrgFilter] = useState("ALL");
  const [isPending, startTransition] = useTransition();
  const { pushToast } = useToast();
  const { live: toyotaLive } = useToyotaLive(initialToyotaLive, true);
  const { live: hardwareLive } = useHardwareLive(initialHardwareLive, true);
  const { live: foodLive } = useFoodLive(initialFoodLive, true);
  useWorkspaceRealtime(["products"]);

  const mergedProducts = useMemo(() => {
    const toyotaProds = toyotaLive?.connected ? toyotaLive.snapshot?.products ?? [] : [];
    const hardwareProds = hardwareLive?.connected ? hardwareLive.snapshot?.products ?? [] : [];
    const foodProds = foodLive?.connected ? foodLive.snapshot?.products ?? [] : [];
    const overrideSlugs = new Set<string>([
      ...(toyotaProds.length > 0 ? ["toyota-dealership"] : []),
      ...(hardwareProds.length > 0 ? ["hardware-services"] : []),
      ...(foodProds.length > 0 ? ["the-hungry-moon", "food-manufacturing"] : []),
    ]);
    return [
      ...products.filter((p) => !p.organizations?.slug || !overrideSlugs.has(p.organizations.slug)),
      ...toyotaProds,
      ...hardwareProds,
      ...foodProds,
    ];
  }, [products, toyotaLive, hardwareLive, foodLive]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedProducts.filter((p) => {
      const matchesOrg = orgFilter === "ALL" || p.organization_id === orgFilter;
      if (!matchesOrg) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.organizations?.name ?? "").toLowerCase().includes(q)
      );
    });
  }, [mergedProducts, search, orgFilter]);

  function handleSaveAvailability(productId: string, nextValue: string) {
    startTransition(async () => {
      const res = await updateProductAvailabilityAction(productId, nextValue);
      if (res.ok) {
        pushToast("Availability updated");
      } else {
        pushToast(res.error ?? "Update failed", "error");
      }
    });
  }

  function renderAvailability(item: Product) {
    if (item.isLive || item.is_live) {
      const lower = item.availability.toLowerCase();
      const isOut = lower.includes("out of stock") || lower.includes("86'd") || lower.startsWith("0 ");
      const isLow = !isOut && lower.includes("low");
      const toneClass = isOut
        ? "bg-red-500/10 text-red-300 ring-red-500/30"
        : isLow
        ? "bg-[#2e200f] text-[#f5a524] ring-[#f5a524]/30"
        : "bg-[#0f2f25] text-[#32d583] ring-[#32d583]/25";
      const dotClass = isOut ? "bg-red-400" : isLow ? "bg-[#f5a524]" : "bg-[#32d583]";
      return (
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ${toneClass}`}
        >
          <span className={`size-1.5 rounded-full ${dotClass}`} />
          {item.availability}
        </span>
      );
    }
    return (
      <InlineEditPill
        value={item.availability}
        disabled={isPending}
        ariaLabel={`Edit availability for ${item.name}`}
        onSave={(next) => handleSaveAvailability(item.id, next)}
      />
    );
  }

  return (
    <>
      <header className="animate-reveal flex flex-col gap-2">
        <span className="w-fit rounded-full bg-[#2e200f] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f5a524] ring-1 ring-[#f5a524]/25">
          Product catalog
        </span>
        <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-[#f4f7fb] sm:text-[34px]">
          All Products
        </h1>
        <p className="text-[14px] font-normal text-[#91a0b7]">
          Every product and service across all businesses
        </p>
      </header>

      <section
        className="animate-reveal flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
        style={{ animationDelay: "70ms" }}
      >
        <div className="flex h-[44px] w-full items-center gap-2.5 rounded-full bg-[#0a1322] px-4 ring-1 ring-white/[0.08] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] focus-within:ring-[#f5a524]/60 sm:max-w-[370px] sm:flex-1">
          <img src="/icons/search.svg" alt="" width={15} height={15} className="shrink-0" />
          <input
            id="products-search"
            name="search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products or services..."
            aria-label="Search products or services"
            className="w-full bg-transparent text-[12.5px] text-[#f4f7fb] placeholder-[#607089] focus:outline-none"
          />
        </div>

        <div className="relative flex w-full items-center sm:w-auto">
          <select
            id="products-org-filter"
            name="organization"
            value={orgFilter}
            onChange={(e) => setOrgFilter(e.target.value)}
            aria-label="Filter by business"
            className="h-[44px] w-full cursor-pointer appearance-none rounded-full bg-[#0a1322] pl-4 pr-10 text-[12.5px] font-medium text-[#f4f7fb] ring-1 ring-white/[0.08] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:ring-white/[0.18] focus:ring-[#f5a524]/60 focus:outline-none sm:w-auto"
          >
            <option value="ALL">All businesses</option>
            {organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
          <img
            src="/icons/chevron-down.svg"
            alt=""
            width={12}
            height={12}
            className="pointer-events-none absolute right-4"
          />
        </div>
      </section>

      <DoubleBezel
        style={{ animationDelay: "130ms" }}
        className="animate-reveal min-w-0"
        innerClassName="flex flex-col gap-4 p-4 sm:p-6"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
            Products &amp; services
          </h2>
          <span className="shrink-0 rounded-full bg-white/[0.04] px-3 py-1 font-mono text-[11px] text-[#91a0b7] ring-1 ring-white/[0.06]">
            {filtered.length} {filtered.length === 1 ? "record" : "records"}
          </span>
        </div>

        {/* Mobile Stacked Cards */}
        <div className="flex flex-col gap-3 md:hidden">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-3 rounded-[14px] bg-[#060c18] p-4 ring-1 ring-white/[0.06]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13.5px] font-medium text-[#f4f7fb]">{item.name}</p>
                  <p className="mt-0.5 text-[11.5px] text-[#91a0b7]">
                    {item.organizations?.name ?? "—"} • {item.category}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-[13px] font-semibold text-[#f4f7fb]">
                  {item.unit_price_label}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.05] pt-2.5">
                {renderAvailability(item)}
                <span className="font-mono text-[11px] text-[#607089]">
                  Updated {item.updated_label}
                </span>
              </div>
            </div>
          ))}
          {filtered.length === 0 && (
            <p className="rounded-[14px] bg-[#060c18] px-4 py-10 text-center text-[12px] text-[#607089] ring-1 ring-white/[0.06]">
              No products or services match your search.
            </p>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden overflow-x-auto rounded-[14px] bg-[#060c18] ring-1 ring-white/[0.06] md:block">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="bg-white/[0.03] text-[10px] font-semibold uppercase tracking-[0.14em] text-[#91a0b7]">
                <th className="px-4 py-3">Product / service</th>
                <th className="px-4 py-3">Business</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Unit price</th>
                <th className="px-4 py-3">Availability</th>
                <th className="px-4 py-3">Updated</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item, idx) => (
                <tr
                  key={item.id}
                  className={`text-[12.5px] transition-colors duration-300 hover:bg-white/[0.025] ${
                    idx > 0 ? "border-t border-white/[0.05]" : ""
                  }`}
                >
                  <td className="px-4 py-3.5 font-medium text-[#f4f7fb]">{item.name}</td>
                  <td className="px-4 py-3.5 text-[#91a0b7]">{item.organizations?.name ?? "—"}</td>
                  <td className="px-4 py-3.5 text-[#91a0b7]">{item.category}</td>
                  <td className="px-4 py-3.5 font-mono text-[12px] text-[#f4f7fb]">
                    {item.unit_price_label}
                  </td>
                  <td className="px-4 py-3.5 text-[#91a0b7]">{renderAvailability(item)}</td>
                  <td className="px-4 py-3.5 font-mono text-[11.5px] text-[#607089]">
                    {item.updated_label}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-[12px] text-[#607089]">
                    No products or services match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </DoubleBezel>
    </>
  );
}
