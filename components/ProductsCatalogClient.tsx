"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { createProductAction, updateProductAvailabilityAction } from "@/app/actions";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState("");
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

  function handleSaveAvailability(productId: string) {
    startTransition(async () => {
      const res = await updateProductAvailabilityAction(productId, editingValue);
      setEditingId(null);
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
        <div className="flex flex-col gap-2">
          <span className="w-fit rounded-full bg-[#2e200f] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f5a524] ring-1 ring-[#f5a524]/25">
            Cross-org catalog
          </span>
          <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-[#f4f7fb] sm:text-[34px]">
            Consolidated Products
          </h1>
          <p className="text-[14px] font-normal text-[#91a0b7]">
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
        <div className="flex h-[44px] w-full items-center gap-2.5 rounded-full bg-[#0a1322] px-4 ring-1 ring-white/[0.08] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] focus-within:ring-[#f5a524]/60 sm:w-[370px]">
          <img src="/icons/search.svg" alt="" width={15} height={15} className="shrink-0" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products or services..."
            aria-label="Search products or services"
            className="w-full bg-transparent text-[12.5px] text-[#f4f7fb] placeholder-[#607089] focus:outline-none"
          />
        </div>

        <div className="relative flex items-center">
          <select
            value={orgFilter}
            onChange={(e) => setOrgFilter(e.target.value)}
            aria-label="Filter by organization"
            className="h-[44px] cursor-pointer appearance-none rounded-full bg-[#0a1322] pl-4 pr-10 text-[12.5px] font-medium text-[#f4f7fb] ring-1 ring-white/[0.08] transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:ring-white/[0.18] focus:ring-[#f5a524]/60 focus:outline-none"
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
            className="pointer-events-none absolute right-4"
          />
        </div>
      </section>

      <DoubleBezel
        style={{ animationDelay: "130ms" }}
        className="animate-reveal"
        innerClassName="flex flex-col gap-4 p-5 sm:p-6"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
            Products &amp; services
          </h2>
          <span className="rounded-full bg-white/[0.04] px-3 py-1 font-mono text-[11px] text-[#91a0b7] ring-1 ring-white/[0.06]">
            {filtered.length} {filtered.length === 1 ? "record" : "records"}
          </span>
        </div>

        <div className="overflow-x-auto rounded-[14px] bg-[#060c18] ring-1 ring-white/[0.06]">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="bg-white/[0.03] text-[10px] font-semibold uppercase tracking-[0.14em] text-[#91a0b7]">
                <th className="px-4 py-3">Product / service</th>
                <th className="px-4 py-3">Organization</th>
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
                  <td className="px-4 py-3.5 text-[#91a0b7]">
                    {editingId === item.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          value={editingValue}
                          onChange={(e) => setEditingValue(e.target.value)}
                          className="w-28 rounded-full bg-[#050a14] px-3 py-1 text-[12px] text-[#f4f7fb] ring-1 ring-[#f5a524]/60 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleSaveAvailability(item.id)}
                          className="cursor-pointer rounded-full bg-[#f5a524] px-2.5 py-1 text-[10px] font-bold text-[#07101f]"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(item.id);
                          setEditingValue(item.availability);
                        }}
                        title="Click to update availability"
                        className="cursor-pointer rounded-full bg-white/[0.03] px-2.5 py-0.5 text-[11.5px] text-[#91a0b7] ring-1 ring-white/[0.06] transition-colors hover:text-[#f5a524] hover:ring-[#f5a524]/40"
                      >
                        {item.availability}
                      </button>
                    )}
                  </td>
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

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#050a14]/80 p-4 backdrop-blur-2xl"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <DoubleBezel className="animate-reveal w-full max-w-[440px]" innerClassName="p-6">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#f5a524]">
                  Catalog Item
                </span>
                <h2 className="text-[19px] font-semibold text-[#f4f7fb]">Add Product / Service</h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="flex size-8 cursor-pointer items-center justify-center rounded-full bg-white/[0.05] text-[#91a0b7] ring-1 ring-white/[0.08] hover:text-[#f4f7fb]"
              >
                ✕
              </button>
            </div>

            <form action={handleCreate} className="flex flex-col gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-[#91a0b7]">Organization</span>
                <select
                  name="organization_id"
                  required
                  defaultValue={organizations[0]?.id}
                  className="h-[42px] rounded-[12px] bg-[#050a14] px-3 text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
                >
                  {organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-[#91a0b7]">
                  Product or service name
                </span>
                <input
                  name="name"
                  required
                  placeholder="Toyota Corolla Cross"
                  className="h-[42px] rounded-[12px] bg-[#050a14] px-3 text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#91a0b7]">Category</span>
                  <input
                    name="category"
                    required
                    placeholder="Vehicle"
                    className="h-[42px] rounded-[12px] bg-[#050a14] px-3 text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#91a0b7]">Unit price</span>
                  <input
                    name="unit_price_label"
                    required
                    placeholder="$28,900"
                    className="h-[42px] rounded-[12px] bg-[#050a14] px-3 font-mono text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-[#91a0b7]">Availability</span>
                <input
                  name="availability"
                  required
                  placeholder="In stock"
                  className="h-[42px] rounded-[12px] bg-[#050a14] px-3 text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
                />
              </label>

              {error && (
                <p className="rounded-[12px] bg-red-500/10 px-3 py-2 text-[12px] text-red-300 ring-1 ring-red-500/30">
                  {error}
                </p>
              )}

              <div className="mt-3 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="cursor-pointer rounded-full bg-white/[0.05] px-4 py-2 text-[12px] font-semibold text-[#f4f7fb] ring-1 ring-white/[0.08]"
                >
                  Cancel
                </button>
                <PillButton type="submit" disabled={isPending} icon="plus">
                  {isPending ? "Saving..." : "Save Product"}
                </PillButton>
              </div>
            </form>
          </DoubleBezel>
        </div>
      )}
    </>
  );
}
