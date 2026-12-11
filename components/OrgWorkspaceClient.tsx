"use client";

import { useEffect, useState, useTransition } from "react";
import {
  createOrgRecordAction,
  updateOrgRecordStatusAction,
  updatePipelineStageAction,
} from "@/app/actions";
import { KpiCard } from "@/components/KpiCard";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
import { PillButton } from "@/components/ui/PillButton";
import { useToast } from "@/components/ui/ToastProvider";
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
  const { pushToast } = useToast();

  useEffect(() => {
    if (!addOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAddOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [addOpen]);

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
      pushToast("Operational record added");
    });
  }

  function handleSaveStatus(recordId: string) {
    startTransition(async () => {
      const res = await updateOrgRecordStatusAction(recordId, editingStatus, organization.slug);
      setEditingRecordId(null);
      if (res.ok) {
        pushToast("Record status updated");
      } else {
        pushToast(res.error ?? "Status update failed", "error");
      }
    });
  }

  function handleStepStage(stage: PipelineStage, delta: number) {
    const nextCount = Math.max(0, stage.count + delta);
    startTransition(async () => {
      const res = await updatePipelineStageAction(stage.id, nextCount, organization.slug);
      if (res.ok) {
        pushToast(`${stage.stage_name} updated to ${nextCount}`);
      } else {
        pushToast(res.error ?? "Pipeline update failed", "error");
      }
    });
  }

  return (
    <>
      {isSuperAdmin && (
        <DoubleBezel
          tone="amber"
          className="animate-reveal"
          innerClassName="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-full bg-[#0a1322] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#f5a524] ring-1 ring-[#f5a524]/30">
              SUPER ADMIN
            </span>
            <span className="text-[12px] font-normal text-[#f4f7fb]">
              Viewing as Super Admin • Organization-level workspace
            </span>
          </div>
          <PillButton href="/dashboard" variant="secondary" icon="back">
            Back to Super Admin Dashboard
          </PillButton>
        </DoubleBezel>
      )}

      <header className="animate-reveal flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <span className="w-fit rounded-full bg-[#2e200f] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f5a524] ring-1 ring-[#f5a524]/25">
            Organization workspace
          </span>
          <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-[#f4f7fb] sm:text-[34px]">
            {organization.dashboard_title}
          </h1>
          <p className="text-[14px] font-normal text-[#91a0b7]">
            {organization.dashboard_subtitle}
          </p>
        </div>
      </header>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {organization.kpis.map((kpi, idx) => (
          <KpiCard
            key={kpi.label}
            delayMs={60 + idx * 50}
            label={kpi.label}
            value={kpi.value}
            detail={kpi.detail}
            icon={kpi.icon}
          />
        ))}
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <DoubleBezel
          style={{ animationDelay: "240ms" }}
          className="animate-reveal min-w-0 xl:col-span-8"
          innerClassName="flex flex-col gap-4 p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
              {organization.table_title}
            </h2>
            <PillButton
              variant="secondary"
              icon="plus"
              onClick={() => {
                setError(null);
                setAddOpen(true);
              }}
            >
              Add Record
            </PillButton>
          </div>

          <div className="overflow-x-auto rounded-[14px] bg-[#060c18] ring-1 ring-white/[0.06]">
            <table className="w-full min-w-[600px] border-collapse text-left">
              <thead>
                <tr className="bg-white/[0.03] text-[10px] font-semibold uppercase tracking-[0.14em] text-[#91a0b7]">
                  {columns.map((col) => (
                    <th key={col} className="px-4 py-3">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {records.map((rec, idx) => (
                  <tr
                    key={rec.id}
                    className={`text-[12.5px] transition-colors duration-300 hover:bg-white/[0.025] ${
                      idx > 0 ? "border-t border-white/[0.05]" : ""
                    }`}
                  >
                    <td className="px-4 py-3.5 font-mono text-[12px] font-medium text-[#f4f7fb]">
                      {rec.reference_code}
                    </td>
                    <td className="px-4 py-3.5 text-[#91a0b7]">{rec.customer_name}</td>
                    <td className="px-4 py-3.5 text-[#91a0b7]">{rec.item_label}</td>
                    <td className="px-4 py-3.5 text-[#91a0b7]">{rec.owner_or_metric}</td>
                    <td className="px-4 py-3.5 text-[#91a0b7]">
                      {editingRecordId === rec.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            value={editingStatus}
                            onChange={(e) => setEditingStatus(e.target.value)}
                            className="w-28 rounded-full bg-[#050a14] px-3 py-1 text-[12px] text-[#f4f7fb] ring-1 ring-[#f5a524]/60 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleSaveStatus(rec.id)}
                            className="cursor-pointer rounded-full bg-[#f5a524] px-2.5 py-1 text-[10px] font-bold text-[#07101f]"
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
                          className="cursor-pointer rounded-full bg-white/[0.03] px-2.5 py-0.5 text-[11.5px] text-[#91a0b7] ring-1 ring-white/[0.06] transition-colors hover:text-[#f5a524] hover:ring-[#f5a524]/40"
                        >
                          {rec.status}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {records.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-[12px] text-[#607089]">
                      No operational records yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </DoubleBezel>

        <DoubleBezel
          style={{ animationDelay: "290ms" }}
          className="animate-reveal xl:col-span-4"
          innerClassName="flex flex-col gap-5 p-5 sm:p-6"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
              Sales pipeline
            </h2>
            <span className="font-mono text-[11px] text-[#607089]">Funnel</span>
          </div>

          <div className="flex flex-col gap-3.5">
            {stages.map((stage, idx) => {
              const pct = Math.max(8, Math.round((stage.count / maxStageCount) * 79));
              return (
                <div key={stage.id} className="group flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-medium text-[#91a0b7]">
                      {stage.stage_name}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleStepStage(stage, -1)}
                        aria-label={`Decrease ${stage.stage_name}`}
                        className="cursor-pointer rounded-full bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-[#91a0b7] opacity-0 ring-1 ring-white/[0.06] transition-all duration-300 hover:text-[#f4f7fb] group-hover:opacity-100"
                      >
                        −
                      </button>
                      <span className="font-mono text-[12px] font-semibold tabular-nums text-[#f4f7fb]">
                        {stage.count}
                      </span>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleStepStage(stage, 1)}
                        aria-label={`Increase ${stage.stage_name}`}
                        className="cursor-pointer rounded-full bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-[#91a0b7] opacity-0 ring-1 ring-white/[0.06] transition-all duration-300 hover:text-[#f4f7fb] group-hover:opacity-100"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div className="h-[7px] w-full overflow-hidden rounded-full bg-[#132138] ring-1 ring-white/[0.04]">
                    <div
                      className="animate-bar h-[7px] rounded-full"
                      style={{
                        width: `${pct}%`,
                        animationDelay: `${320 + idx * 70}ms`,
                        backgroundColor: stage.color || "#f5a524",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </DoubleBezel>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {organization.summary_panels.map((panel, idx) => (
          <DoubleBezel
            key={panel.title}
            style={{ animationDelay: `${340 + idx * 60}ms` }}
            className="animate-reveal"
            innerClassName="flex flex-col gap-3 p-5 sm:p-6"
          >
            <h3 className="text-[16px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
              {panel.title}
            </h3>
            <p className="text-[13px] font-normal leading-[1.6] text-[#91a0b7]">{panel.body}</p>
          </DoubleBezel>
        ))}
      </section>

      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#050a14]/80 p-4 backdrop-blur-2xl"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddOpen(false);
          }}
        >
          <DoubleBezel className="animate-reveal w-full max-w-[440px]" innerClassName="p-6">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#f5a524]">
                  {organization.name}
                </span>
                <h2 className="text-[18px] font-semibold text-[#f4f7fb]">
                  Add {organization.table_title} Record
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                aria-label="Close modal"
                className="flex size-8 cursor-pointer items-center justify-center rounded-full bg-white/[0.05] text-[#91a0b7] ring-1 ring-white/[0.08] hover:text-[#f4f7fb]"
              >
                ✕
              </button>
            </div>

            <form action={handleAddRecord} className="flex flex-col gap-3.5">
              <input type="hidden" name="organization_id" value={organization.id} />
              <input type="hidden" name="slug" value={organization.slug} />

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#91a0b7]">{columns[0]}</span>
                  <input
                    name="reference_code"
                    required
                    placeholder="REF-1099"
                    className="h-[42px] rounded-[12px] bg-[#050a14] px-3 font-mono text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#91a0b7]">{columns[1]}</span>
                  <input
                    name="customer_name"
                    required
                    placeholder="Acme Corp"
                    className="h-[42px] rounded-[12px] bg-[#050a14] px-3 text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-[#91a0b7]">{columns[2]}</span>
                <input
                  name="item_label"
                  required
                  placeholder="Service or product item"
                  className="h-[42px] rounded-[12px] bg-[#050a14] px-3 text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#91a0b7]">{columns[3]}</span>
                  <input
                    name="owner_or_metric"
                    required
                    placeholder="Assigned owner / qty"
                    className="h-[42px] rounded-[12px] bg-[#050a14] px-3 text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#91a0b7]">{columns[4]}</span>
                  <input
                    name="status"
                    required
                    placeholder="In progress"
                    className="h-[42px] rounded-[12px] bg-[#050a14] px-3 text-[13px] text-[#f4f7fb] ring-1 ring-white/[0.08] focus:ring-[#f5a524]/60 focus:outline-none"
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
                  onClick={() => setAddOpen(false)}
                  className="cursor-pointer rounded-full bg-white/[0.05] px-4 py-2 text-[12px] font-semibold text-[#f4f7fb] ring-1 ring-white/[0.08]"
                >
                  Cancel
                </button>
                <PillButton type="submit" disabled={isPending} icon="plus">
                  {isPending ? "Saving..." : "Save Record"}
                </PillButton>
              </div>
            </form>
          </DoubleBezel>
        </div>
      )}
    </>
  );
}
