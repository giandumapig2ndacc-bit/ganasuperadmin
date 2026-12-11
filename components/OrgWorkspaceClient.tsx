"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import {
  createOrgRecordAction,
  updateOrgRecordStatusAction,
  updatePipelineStageAction,
} from "@/app/actions";
import { KpiCard } from "@/components/KpiCard";
import type { Organization, OrgRecord, PipelineStage } from "@/lib/types";

interface OrgWorkspaceClientProps {
  organization: Organization;
  records: OrgRecord[];
  stages: PipelineStage[];
  isSuperAdmin: boolean;
}

export function OrgWorkspaceClient({
  organization,
  records,
  stages,
  isSuperAdmin,
}: OrgWorkspaceClientProps) {
  const [addOpen, setAddOpen] = useState(false);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [editingStatus, setEditingStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const columns =
    organization.table_columns.length === 5
      ? organization.table_columns
      : ["Reference", "Customer", "Item", "Owner", "Status"];

  const maxStageCount = Math.max(1, ...stages.map((s) => s.count));

  function handleAddRecord(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await createOrgRecordAction(formData);
      if (!res.ok) {
        setError(res.error ?? "Could not add record.");
        return;
      }
      setAddOpen(false);
    });
  }

  function handleSaveStatus(recordId: string) {
    startTransition(async () => {
      await updateOrgRecordStatusAction(recordId, editingStatus, organization.slug);
      setEditingRecordId(null);
    });
  }

  function handleStepStage(stage: PipelineStage, delta: number) {
    startTransition(async () => {
      await updatePipelineStageAction(stage.id, Math.max(0, stage.count + delta), organization.slug);
    });
  }

  return (
    <>
      {isSuperAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border-b border-[#f5a524] bg-[#3b2a14] px-[16px] py-[11px]">
          <div className="flex flex-wrap items-center gap-[9px]">
            <span className="rounded-full bg-[#182940] px-[9px] py-[5px] text-[10px] font-bold uppercase text-[#f5a524]">
              SUPER ADMIN
            </span>
            <span className="text-[11px] font-normal text-[#f4f7fb]">
              Viewing as Super Admin • Organization-level workspace
            </span>
          </div>
          <Link
            href="/dashboard"
            className="rounded-[10px] border border-[#253650] bg-[#132238] px-[16px] py-[10px] text-[12px] font-bold text-[#f4f7fb] transition-colors hover:border-[#f5a524]"
          >
            Back to Super Admin Dashboard
          </Link>
        </div>
      )}

      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-[6px]">
          <h1 className="text-[30px] font-normal leading-tight text-[#f4f7fb]">
            {organization.dashboard_title}
          </h1>
          <p className="text-[14px] font-normal text-[#91a0b7]">
            {organization.dashboard_subtitle}
          </p>
        </div>
      </header>

      <section className="grid grid-cols-1 gap-[14px] sm:grid-cols-2 xl:grid-cols-4">
        {organization.kpis.map((kpi) => (
          <KpiCard
            key={kpi.label}
            label={kpi.label}
            value={kpi.value}
            detail={kpi.detail}
            icon={kpi.icon}
          />
        ))}
      </section>

      <section className="grid grid-cols-1 gap-[16px] xl:grid-cols-[1fr_330px]">
        <div className="flex min-w-0 flex-col gap-[16px] rounded-[14px] border border-[#253650] bg-[#0e1a2d] p-[20px]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[16px] font-bold text-[#f4f7fb]">{organization.table_title}</h2>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setAddOpen(true);
              }}
              className="cursor-pointer rounded-[8px] border border-[#253650] bg-[#132238] px-3 py-1.5 text-[11px] font-bold text-[#f5a524] transition-colors hover:border-[#f5a524]"
            >
              + Add Record
            </button>
          </div>

          <div className="overflow-x-auto rounded-[10px] border border-[#253650]">
            <table className="w-full min-w-[600px] border-collapse text-left">
              <thead>
                <tr className="bg-[#182940] text-[10px] font-bold uppercase text-[#91a0b7]">
                  {columns.map((col) => (
                    <th key={col} className="px-[14px] py-[11px]">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {records.map((rec, idx) => (
                  <tr
                    key={rec.id}
                    className={`text-[12px] ${idx > 0 ? "border-t border-[#253650]" : ""}`}
                  >
                    <td className="px-[14px] py-[13px] text-[#f4f7fb]">{rec.reference_code}</td>
                    <td className="px-[14px] py-[13px] text-[#91a0b7]">{rec.customer_name}</td>
                    <td className="px-[14px] py-[13px] text-[#91a0b7]">{rec.item_label}</td>
                    <td className="px-[14px] py-[13px] text-[#91a0b7]">{rec.owner_or_metric}</td>
                    <td className="px-[14px] py-[13px] text-[#91a0b7]">
                      {editingRecordId === rec.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            value={editingStatus}
                            onChange={(e) => setEditingStatus(e.target.value)}
                            className="w-28 rounded border border-[#f5a524] bg-[#07101f] px-2 py-0.5 text-[12px] text-[#f4f7fb] focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleSaveStatus(rec.id)}
                            className="cursor-pointer rounded bg-[#f5a524] px-2 py-0.5 text-[10px] font-bold text-[#07101f]"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRecordId(rec.id);
                            setEditingStatus(rec.status);
                          }}
                          title="Click to update status"
                          className="cursor-pointer text-left hover:text-[#f5a524]"
                        >
                          {rec.status}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {records.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-[14px] py-8 text-center text-[12px] text-[#607089]">
                      No operational records yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex flex-col gap-[16px] rounded-[14px] border border-[#253650] bg-[#0e1a2d] p-[20px]">
          <h2 className="text-[16px] font-bold text-[#f4f7fb]">Sales pipeline</h2>
          <div className="flex flex-col gap-[11px]">
            {stages.map((stage) => {
              const pct = Math.max(8, Math.round((stage.count / maxStageCount) * 79));
              return (
                <div key={stage.id} className="group flex flex-col gap-[6px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-normal text-[#91a0b7]">
                      {stage.stage_name}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleStepStage(stage, -1)}
                        aria-label={`Decrease ${stage.stage_name}`}
                        className="cursor-pointer rounded px-1 text-[10px] text-[#607089] opacity-0 transition-opacity hover:bg-[#182940] hover:text-[#f4f7fb] group-hover:opacity-100"
                      >
                        −
                      </button>
                      <span className="text-[12px] font-bold text-[#f4f7fb]">{stage.count}</span>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleStepStage(stage, 1)}
                        aria-label={`Increase ${stage.stage_name}`}
                        className="cursor-pointer rounded px-1 text-[10px] text-[#607089] opacity-0 transition-opacity hover:bg-[#182940] hover:text-[#f4f7fb] group-hover:opacity-100"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div className="h-[7px] w-full overflow-hidden rounded-full bg-[#182940]">
                    <div
                      className="h-[7px] rounded-full transition-all"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: stage.color || "#f5a524",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-[16px] md:grid-cols-2">
        {organization.summary_panels.map((panel) => (
          <div
            key={panel.title}
            className="flex flex-col gap-[16px] rounded-[14px] border border-[#253650] bg-[#0e1a2d] p-[20px]"
          >
            <h3 className="text-[16px] font-bold text-[#f4f7fb]">{panel.title}</h3>
            <p className="text-[13px] font-normal leading-[1.5] text-[#91a0b7]">{panel.body}</p>
          </div>
        ))}
      </section>

      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-[440px] rounded-[16px] border border-[#253650] bg-[#0e1a2d] p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[18px] font-bold text-[#f4f7fb]">
                Add {organization.table_title} Record
              </h2>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="cursor-pointer text-[#91a0b7] hover:text-[#f4f7fb]"
              >
                ✕
              </button>
            </div>

            <form action={handleAddRecord} className="flex flex-col gap-3.5">
              <input type="hidden" name="organization_id" value={organization.id} />
              <input type="hidden" name="slug" value={organization.slug} />

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-[#91a0b7]">{columns[0]}</span>
                  <input
                    name="reference_code"
                    required
                    placeholder="REF-1099"
                    className="h-[40px] rounded-[10px] border border-[#253650] bg-[#07101f] px-3 text-[13px] text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-[#91a0b7]">{columns[1]}</span>
                  <input
                    name="customer_name"
                    required
                    placeholder="Acme Corp"
                    className="h-[40px] rounded-[10px] border border-[#253650] bg-[#07101f] px-3 text-[13px] text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] text-[#91a0b7]">{columns[2]}</span>
                <input
                  name="item_label"
                  required
                  placeholder="Service or product item"
                  className="h-[40px] rounded-[10px] border border-[#253650] bg-[#07101f] px-3 text-[13px] text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-[#91a0b7]">{columns[3]}</span>
                  <input
                    name="owner_or_metric"
                    required
                    placeholder="Assigned owner / qty"
                    className="h-[40px] rounded-[10px] border border-[#253650] bg-[#07101f] px-3 text-[13px] text-[#f4f7fb] focus:border-[#f5a524] focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] text-[#91a0b7]">{columns[4]}</span>
                  <input
                    name="status"
                    required
                    placeholder="In progress"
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
                  onClick={() => setAddOpen(false)}
                  className="cursor-pointer rounded-[10px] border border-[#253650] bg-[#132238] px-4 py-2 text-[12px] font-bold text-[#f4f7fb]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="cursor-pointer rounded-[10px] bg-[#f5a524] px-4 py-2 text-[12px] font-bold text-[#07101f] disabled:opacity-60"
                >
                  {isPending ? "Saving..." : "Save Record"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
