"use client";

import { useMemo, useState, useTransition } from "react";
import { createProductAction, updateProductAvailabilityAction } from "@/app/actions";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
import { InlineEditPill } from "@/components/ui/InlineEditPill";
import { ModalShell } from "@/components/ui/ModalShell";
import { PillButton } from "@/components/ui/PillButton";
import { useToast } from "@/components/ui/ToastProvider";
import type { Organization, Product } from "@/lib/types";

interface ProductsCatalogClientProps {
  products: Product[];
  organizations: Organization[];
}

export function ProductsCatalogClient({ products, organizations }: ProductsCatalogClientProps) {
  const [search, setSearch] = useState("");
  const [orgFilter, setOrgFilter] = useState("ALL");
  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const { pushToast } = useToast();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchesOrg = orgFilter === "ALL" || p.organization_id === orgFilter;
      if (!matchesOrg) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.organizations?.name ?? "").toLowerCase().includes(q)
      );
    });
  }, [products, search, orgFilter]);

  function handleCreate(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await createProductAction(formData);
      if (!res.ok) {
        setError(res.error ?? "Failed to create product.");
        return;
      }
      setModalOpen(false);
      pushToast("Product added to catalog");
    });
  }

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

  return (
    <>
      <header className="animate-reveal flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-3">
          <span className="w-fit rounded-full bg-[#EFE8DA] px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#B86B11] ring-1 ring-[#161412]/[0.08]">
            Cross-org catalog
          </span>
          <h1 className="font-serif text-[38px] font-normal leading-[1.04] tracking-[-0.03em] text-[#161412] sm:text-[50px]">
            Consolidated <em className="italic text-[#B86B11]">Products</em>
          </h1>
          <p className="text-[14px] font-normal text-[#5F5950]">
            Cross-organization catalog of products and services
          </p>
        </div>

        <PillButton
          icon="plus"
          onClick={() => {
            setError(null);
            setModalOpen(true);
          }}
        >
          Add Product
        </PillButton>
      </header>

      <section
        className="animate-reveal flex flex-wrap items-center justify-between gap-3"
        style={{ animationDelay: "70ms" }}
      >
        <div className="flex h-[46px] w-full items-center gap-2.5 rounded-full bg-[#FFFDF9] px-4 ring-1 ring-[#161412]/[0.1] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] focus-within:ring-[#B86B11] sm:w-[380px]">
          <img
            src="/icons/search.svg"
            alt=""
            width={15}
            height={15}
            className="shrink-0 brightness-[0.25]"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products or services..."
            aria-label="Search products or services"
            className="w-full bg-transparent text-[13px] text-[#161412] placeholder-[#8B8378] focus:outline-none"
          />
        </div>

        <div className="relative flex items-center">
          <select
            value={orgFilter}
            onChange={(e) => setOrgFilter(e.target.value)}
            aria-label="Filter by organization"
            className="h-[46px] cursor-pointer appearance-none rounded-full bg-[#FFFDF9] pl-4 pr-10 text-[12.5px] font-medium text-[#161412] ring-1 ring-[#161412]/[0.1] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:ring-[#161412]/[0.25] focus:ring-[#B86B11] focus:outline-none"
          >
            <option value="ALL">All organizations</option>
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
            className="pointer-events-none absolute right-4 brightness-[0.25]"
          />
        </div>
      </section>

      <DoubleBezel
        style={{ animationDelay: "130ms" }}
        className="animate-reveal"
        innerClassName="flex flex-col gap-5 p-6 sm:p-7"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-[22px] font-normal tracking-[-0.02em] text-[#161412]">
            Products &amp; services
          </h2>
          <span className="rounded-full bg-[#F2ECE0] px-3 py-1 font-mono text-[11px] text-[#5F5950]">
            {filtered.length} {filtered.length === 1 ? "record" : "records"}
          </span>
        </div>

        <div className="overflow-x-auto rounded-[16px] bg-[#FAF7F0] ring-1 ring-[#161412]/[0.07]">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="bg-[#EFE8DA] text-[10px] font-semibold uppercase tracking-[0.16em] text-[#5F5950]">
                <th className="px-4 py-3.5">Product / service</th>
                <th className="px-4 py-3.5">Organization</th>
                <th className="px-4 py-3.5">Category</th>
                <th className="px-4 py-3.5">Unit price</th>
                <th className="px-4 py-3.5">Availability</th>
                <th className="px-4 py-3.5">Updated</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item, idx) => (
                <tr
                  key={item.id}
                  className={`text-[12.5px] transition-colors duration-300 hover:bg-[#F2ECE0]/60 ${
                    idx > 0 ? "border-t border-[#161412]/[0.06]" : ""
                  }`}
                >
                  <td className="px-4 py-3.5 font-medium text-[#161412]">{item.name}</td>
                  <td className="px-4 py-3.5 text-[#5F5950]">{item.organizations?.name ?? "—"}</td>
                  <td className="px-4 py-3.5 text-[#5F5950]">{item.category}</td>
                  <td className="px-4 py-3.5 font-mono text-[12px] font-medium text-[#161412]">
                    {item.unit_price_label}
                  </td>
                  <td className="px-4 py-3.5">
                    <InlineEditPill
                      value={item.availability}
                      disabled={isPending}
                      ariaLabel={`Edit availability for ${item.name}`}
                      onSave={(next) => handleSaveAvailability(item.id, next)}
                    />
                  </td>
                  <td className="px-4 py-3.5 font-mono text-[11.5px] text-[#8B8378]">
                    {item.updated_label}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-[12px] text-[#8B8378]">
                    No products or services match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </DoubleBezel>

      <ModalShell
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        eyebrow="Catalog Item"
        title="Add Product / Service"
      >
        <form action={handleCreate} className="flex flex-col gap-3.5">
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-[#5F5950]">Organization</span>
            <select
              name="organization_id"
              required
              defaultValue={organizations[0]?.id}
              className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
            >
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-[#5F5950]">Product or service name</span>
            <input
              name="name"
              required
              placeholder="Toyota Corolla Cross"
              className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#5F5950]">Category</span>
              <input
                name="category"
                required
                placeholder="Vehicle"
                className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#5F5950]">Unit price</span>
              <input
                name="unit_price_label"
                required
                placeholder="$28,900"
                className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 font-mono text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-[#5F5950]">Availability</span>
            <input
              name="availability"
              required
              placeholder="In stock"
              className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
            />
          </label>

          {error && (
            <p className="rounded-[12px] bg-red-50 px-3 py-2 text-[12px] text-red-800 ring-1 ring-red-300">
              {error}
            </p>
          )}

          <div className="mt-3 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="cursor-pointer rounded-full bg-[#F2ECE0] px-4 py-2 text-[12px] font-medium text-[#161412] ring-1 ring-[#161412]/[0.1]"
            >
              Cancel
            </button>
            <PillButton type="submit" disabled={isPending} icon="plus">
              {isPending ? "Saving..." : "Save Product"}
            </PillButton>
          </div>
        </form>
      </ModalShell>
    </>
  );
}
