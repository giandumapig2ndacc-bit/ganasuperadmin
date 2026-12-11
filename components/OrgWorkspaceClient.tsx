"use client";

import { useState, useTransition } from "react";
import {
  createOrgRecordAction,
  updateOrgRecordStatusAction,
  updatePipelineStageAction,
} from "@/app/actions";
import { KpiCard } from "@/components/KpiCard";
import { DoubleBezel } from "@/components/ui/DoubleBezel";
import { InlineEditPill } from "@/components/ui/InlineEditPill";
import { ModalShell } from "@/components/ui/ModalShell";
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
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const { pushToast } = useToast();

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

  function handleSaveStatus(recordId: string, nextStatus: string) {
    startTransition(async () => {
      const res = await updateOrgRecordStatusAction(recordId, nextStatus, organization.slug);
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
            <span className="rounded-full bg-[#161412] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F5A524]">
              SUPER ADMIN
            </span>
            <span className="text-[12.5px] font-medium text-[#161412]">
              Viewing as Super Admin • Organization-level workspace
            </span>
          </div>
          <PillButton href="/dashboard" variant="primary" icon="back">
            Back to Super Admin Dashboard
          </PillButton>
        </DoubleBezel>
      )}

      <header className="animate-reveal flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-3">
          <span className="w-fit rounded-full bg-[#EFE8DA] px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#B86B11] ring-1 ring-[#161412]/[0.08]">
            Organization workspace
          </span>
          <h1 className="font-serif text-[36px] font-normal leading-[1.04] tracking-[-0.03em] text-[#161412] sm:text-[48px]">
            {organization.dashboard_title}
          </h1>
          <p className="text-[14px] font-normal text-[#5F5950]">
            {organization.dashboard_subtitle}
          </p>
        </div>
      </header>

      <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {organization.kpis.map((kpi, idx) => (
          <KpiCard
            key={kpi.label}
            featured={idx === 0}
            delayMs={60 + idx * 50}
            label={kpi.label}
            value={kpi.value}
            detail={kpi.detail}
            icon={kpi.icon}
          />
        ))}
      </section>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <DoubleBezel
          style={{ animationDelay: "240ms" }}
          className="animate-reveal min-w-0 xl:col-span-8"
          innerClassName="flex flex-col gap-5 p-6 sm:p-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-serif text-[22px] font-normal tracking-[-0.02em] text-[#161412]">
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

          <div className="overflow-x-auto rounded-[16px] bg-[#FAF7F0] ring-1 ring-[#161412]/[0.07]">
            <table className="w-full min-w-[600px] border-collapse text-left">
              <thead>
                <tr className="bg-[#EFE8DA] text-[10px] font-semibold uppercase tracking-[0.16em] text-[#5F5950]">
                  {columns.map((col) => (
                    <th key={col} className="px-4 py-3.5">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {records.map((rec, idx) => (
                  <tr
                    key={rec.id}
                    className={`text-[12.5px] transition-colors duration-300 hover:bg-[#F2ECE0]/60 ${
                      idx > 0 ? "border-t border-[#161412]/[0.06]" : ""
                    }`}
                  >
                    <td className="px-4 py-3.5 font-mono text-[12px] font-medium text-[#161412]">
                      {rec.reference_code}
                    </td>
                    <td className="px-4 py-3.5 text-[#5F5950]">{rec.customer_name}</td>
                    <td className="px-4 py-3.5 text-[#5F5950]">{rec.item_label}</td>
                    <td className="px-4 py-3.5 text-[#5F5950]">{rec.owner_or_metric}</td>
                    <td className="px-4 py-3.5">
                      <InlineEditPill
                        value={rec.status}
                        disabled={isPending}
                        ariaLabel={`Edit status for ${rec.reference_code}`}
                        onSave={(next) => handleSaveStatus(rec.id, next)}
                      />
                    </td>
                  </tr>
                ))}
                {records.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-[12px] text-[#8B8378]">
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
          innerClassName="flex flex-col gap-5 p-6 sm:p-7"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-[22px] font-normal tracking-[-0.02em] text-[#161412]">
              Sales pipeline
            </h2>
            <span className="rounded-full bg-[#F2ECE0] px-2.5 py-0.5 font-mono text-[10.5px] text-[#5F5950]">
              Funnel
            </span>
          </div>

          <div className="flex flex-col gap-4">
            {stages.map((stage, idx) => {
              const pct = Math.max(8, Math.round((stage.count / maxStageCount) * 82));
              const isClosed = stage.stage_name.toLowerCase().includes("closed");
              return (
                <div key={stage.id} className="group flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[#5F5950]">
                      {stage.stage_name}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleStepStage(stage, -1)}
                        aria-label={`Decrease ${stage.stage_name}`}
                        className="cursor-pointer rounded-full bg-[#F2ECE0] px-1.5 py-0.5 text-[10px] text-[#5F5950] opacity-100 ring-1 ring-[#161412]/[0.08] transition-all duration-300 hover:bg-[#161412] hover:text-[#F5F1E8] focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                      >
                        −
                      </button>
                      <span className="font-mono text-[12.5px] font-semibold tabular-nums text-[#161412]">
                        {stage.count}
                      </span>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleStepStage(stage, 1)}
                        aria-label={`Increase ${stage.stage_name}`}
                        className="cursor-pointer rounded-full bg-[#F2ECE0] px-1.5 py-0.5 text-[10px] text-[#5F5950] opacity-100 ring-1 ring-[#161412]/[0.08] transition-all duration-300 hover:bg-[#161412] hover:text-[#F5F1E8] focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div className="h-[8px] w-full overflow-hidden rounded-full bg-[#EAE3D5]">
                    <div
                      className="animate-bar h-[8px] rounded-full"
                      style={{
                        width: `${pct}%`,
                        animationDelay: `${320 + idx * 70}ms`,
                        backgroundColor: isClosed ? "#1B6B52" : "#B86B11",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </DoubleBezel>
      </section>

      <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {organization.summary_panels.map((panel, idx) => (
          <DoubleBezel
            key={panel.title}
            style={{ animationDelay: `${340 + idx * 60}ms` }}
            className="animate-reveal"
            innerClassName="flex flex-col gap-3 p-6 sm:p-7"
          >
            <h3 className="font-serif text-[21px] font-normal tracking-[-0.01em] text-[#161412]">
              {panel.title}
            </h3>
            <p className="text-[13.5px] font-normal leading-[1.65] text-[#5F5950]">{panel.body}</p>
          </DoubleBezel>
        ))}
      </section>

      <ModalShell
        open={addOpen}
        onClose={() => setAddOpen(false)}
        eyebrow={organization.name}
        title={`Add ${organization.table_title} Record`}
      >
        <form action={handleAddRecord} className="flex flex-col gap-3.5">
          <input type="hidden" name="organization_id" value={organization.id} />
          <input type="hidden" name="slug" value={organization.slug} />

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#5F5950]">{columns[0]}</span>
              <input
                name="reference_code"
                required
                placeholder="REF-1099"
                className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 font-mono text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#5F5950]">{columns[1]}</span>
              <input
                name="customer_name"
                required
                placeholder="Acme Corp"
                className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium text-[#5F5950]">{columns[2]}</span>
            <input
              name="item_label"
              required
              placeholder="Service or product item"
              className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#5F5950]">{columns[3]}</span>
              <input
                name="owner_or_metric"
                required
                placeholder="Assigned owner / qty"
                className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#5F5950]">{columns[4]}</span>
              <input
                name="status"
                required
                placeholder="In progress"
                className="h-[42px] rounded-[12px] bg-[#F5F1E8] px-3 text-[13px] text-[#161412] ring-1 ring-[#161412]/[0.1] focus:bg-[#FFFDF9] focus:ring-[#B86B11] focus:outline-none"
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
              onClick={() => setAddOpen(false)}
              className="cursor-pointer rounded-full bg-[#F2ECE0] px-4 py-2 text-[12px] font-medium text-[#161412] ring-1 ring-[#161412]/[0.1]"
            >
              Cancel
            </button>
            <PillButton type="submit" disabled={isPending} icon="plus">
              {isPending ? "Saving..." : "Save Record"}
            </PillButton>
          </div>
        </form>
      </ModalShell>
    </>
  );
}
