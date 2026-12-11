"use client";

import { useMemo, useState, useTransition } from "react";
import { createProductAction, updateProductAvailabilityAction } from "@/app/actions";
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
    });
  }

  function handleSaveAvailability(productId: string) {
    startTransition(async () => {
      await updateProductAvailabilityAction(productId, editingValue);
      setEditingId(null);
    });
  }

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-[6px]">
          <h1 className="text-[30px] font-normal leading-tight text-[#f4f7fb]">
            Consolidated Products
          </h1>
          <p className="text-[14px] font-normal text-[#91a0b7]">
            Cross-organization catalog of products and services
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
          + Add Product
        </button>
      </header>

      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex h-[42px] w-full items-center gap-[10px] rounded-[10px] border border-[#253650] bg-[#0e1a2d] px-[14px] focus-within:border-[#f5a524] sm:w-[360px]">
          <img src="/icons/search.svg" alt="" width={15} height={15} className="shrink-0" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products or services..."
            aria-label="Search products or services"
            className="w-full bg-transparent text-[12px] text-[#f4f7fb] placeholder-[#607089] focus:outline-none"
          />
        </div>

        <div className="relative flex items-center">
          <select
            value={orgFilter}
            onChange={(e) => setOrgFilter(e.target.value)}
            aria-label="Filter by organization"
            className="h-[42px] cursor-pointer appearance-none rounded-[10px] border border-[#253650] bg-[#132238] pl-[14px] pr-[36px] text-[12px] font-normal text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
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
            className="pointer-events-none absolute right-[14px]"
          />
        </div>
      </section>

      <section className="flex flex-col gap-[16px] rounded-[14px] border border-[#253650] bg-[#0e1a2d] p-[20px]">
        <div className="flex items-center justify-between">
          <h2 className="text-[16px] font-bold text-[#f4f7fb]">Products &amp; services</h2>
          <span className="text-[11px] font-normal text-[#91a0b7]">
            {filtered.length} {filtered.length === 1 ? "record" : "records"}
          </span>
        </div>

        <div className="overflow-x-auto rounded-[10px] border border-[#253650]">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="bg-[#182940] text-[10px] font-bold uppercase text-[#91a0b7]">
                <th className="px-[14px] py-[11px]">Product / service</th>
                <th className="px-[14px] py-[11px]">Organization</th>
                <th className="px-[14px] py-[11px]">Category</th>
                <th className="px-[14px] py-[11px]">Unit price</th>
                <th className="px-[14px] py-[11px]">Availability</th>
                <th className="px-[14px] py-[11px]">Updated</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item, idx) => (
                <tr
                  key={item.id}
                  className={`text-[12px] ${idx > 0 ? "border-t border-[#253650]" : ""}`}
                >
                  <td className="px-[14px] py-[13px] text-[#f4f7fb]">{item.name}</td>
                  <td className="px-[14px] py-[13px] text-[#91a0b7]">
                    {item.organizations?.name ?? "—"}
                  </td>
                  <td className="px-[14px] py-[13px] text-[#91a0b7]">{item.category}</td>
                  <td className="px-[14px] py-[13px] text-[#91a0b7]">{item.unit_price_label}</td>
                  <td className="px-[14px] py-[13px] text-[#91a0b7]">
                    {editingId === item.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          value={editingValue}
                          onChange={(e) => setEditingValue(e.target.value)}
                          className="w-28 rounded border border-[#f5a524] bg-[#07101f] px-2 py-0.5 text-[12px] text-[#f4f7fb] focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleSaveAvailability(item.id)}
                          className="cursor-pointer rounded bg-[#f5a524] px-2 py-0.5 text-[10px] font-bold text-[#07101f]"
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
                        className="cursor-pointer text-left hover:text-[#f5a524]"
                      >
                        {item.availability}
                      </button>
                    )}
                  </td>
                  <td className="px-[14px] py-[13px] text-[#91a0b7]">{item.updated_label}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-[14px] py-8 text-center text-[12px] text-[#607089]">
                    No products or services match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-[440px] rounded-[16px] border border-[#253650] bg-[#0e1a2d] p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[18px] font-bold text-[#f4f7fb]">Add Product / Service</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="cursor-pointer text-[#91a0b7] hover:text-[#f4f7fb]"
              >
                ✕
              </button>
            </div>

            <form action={handleCreate} className="flex flex-col gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] text-[#91a0b7]">Organization</span>
                <select
                  name="organization_id"
                  required
                  defaultValue={organizations[0]?.id}
                  className="h-[40px] rounded-[10px] border border-[#253650] bg-[#07101f] px-3 text-[13px] text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
                >
                  {organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] text-[#91a0b7]">Product or service name</span>
                <input
                  name="name"
                  required
                  placeholder="Toyota Corolla Cross"
                  className="h-[40px] rounded-[10px] border border-[#253650] bg-[#07101f] px-3 text-[13px] text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-[#91a0b7]">Category</span>
                  <input
                    name="category"
                    required
                    placeholder="Vehicle"
                    className="h-[40px] rounded-[10px] border border-[#253650] bg-[#07101f] px-3 text-[13px] text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-[#91a0b7]">Unit price</span>
                  <input
                    name="unit_price_label"
                    required
                    placeholder="$28,900"
                    className="h-[40px] rounded-[10px] border border-[#253650] bg-[#07101f] px-3 text-[13px] text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] text-[#91a0b7]">Availability</span>
                <input
                  name="availability"
                  required
                  placeholder="In stock"
                  className="h-[40px] rounded-[10px] border border-[#253650] bg-[#07101f] px-3 text-[13px] text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
                />
              </label>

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
                  {isPending ? "Saving..." : "Save Product"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
