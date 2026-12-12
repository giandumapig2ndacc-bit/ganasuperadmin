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
import { LiveSyncBadge, useLiveFeed } from "@/components/ui/LiveSyncBadge";
import { ModalShell } from "@/components/ui/ModalShell";
import { PillButton } from "@/components/ui/PillButton";
import { useToast } from "@/components/ui/ToastProvider";
import { useWorkspaceRealtime } from "@/components/ui/useWorkspaceRealtime";
import type { ToyotaLiveResult, ToyotaPipelineStage } from "@/lib/toyota-metrics";
import type { Organization, OrgRecord, PipelineStage } from "@/lib/types";

interface OrgWorkspaceClientProps {
  organization: Organization;
  records: OrgRecord[];
  stages: PipelineStage[];
  isSuperAdmin: boolean;
  initialLiveFeed?: ToyotaLiveResult | null;
}

export function OrgWorkspaceClient({
  organization,
  records,
  stages,
  isSuperAdmin,
  initialLiveFeed = null,
}: OrgWorkspaceClientProps) {
  const [addOpen, setAddOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const { pushToast } = useToast();

  const isHardwareWorkspace = organization.slug === "hardware-services";
  const isFoodWorkspace = organization.slug === "the-hungry-moon";
  const isLiveWorkspace = Boolean(initialLiveFeed);
  const streamUrl = isHardwareWorkspace
    ? "/api/live/hardware/stream"
    : isFoodWorkspace
    ? "/api/live/food/stream"
    : "/api/live/toyota/stream";
  const refreshUrl = isHardwareWorkspace
    ? "/api/live/hardware"
    : isFoodWorkspace
    ? "/api/live/food"
    : "/api/live/toyota";
  const feedName = isHardwareWorkspace
    ? "Iron Stock"
    : isFoodWorkspace
    ? "Hungry Moon"
    : "Toyota Dealership";
  const adminLabel = isHardwareWorkspace
    ? "Open Iron Stock Admin"
    : isFoodWorkspace
    ? "Open Hungry Moon Admin"
    : "Open Toyota Admin";

  const { live, streamStatus, refreshing, refresh } = useLiveFeed(
    streamUrl,
    refreshUrl,
    initialLiveFeed,
    isLiveWorkspace
  );
  useWorkspaceRealtime(["org_records", "pipeline_stages"], organization.id, !isLiveWorkspace);
  const liveSnap = live?.connected ? live.snapshot : null;
  const isReadOnlyLive = isLiveWorkspace;
  const isLiveOffline = isLiveWorkspace && !liveSnap;

  const activeKpis = liveSnap ? liveSnap.kpis : isLiveWorkspace ? [] : organization.kpis;
  const activeTableTitle = liveSnap
    ? liveSnap.tableTitle
    : isLiveWorkspace
    ? isHardwareWorkspace
      ? "Recent orders & stock movements"
      : isFoodWorkspace
      ? "Live orders, bookings & POs"
      : "Recent sales & test drives"
    : organization.table_title;
  const rawColumns = liveSnap ? liveSnap.tableColumns : organization.table_columns;
  const columns =
    rawColumns.length === 5 ? rawColumns : ["Reference", "Customer", "Item", "Owner", "Status"];
  const activeRecords = liveSnap ? liveSnap.records : isLiveWorkspace ? [] : records;
  const activeStages: ToyotaPipelineStage[] = liveSnap
    ? liveSnap.stages
    : isLiveWorkspace
    ? []
    : stages;
  const activeSummaryPanels = liveSnap
    ? liveSnap.summaryPanels
    : isLiveWorkspace
    ? []
    : organization.summary_panels;

  const maxStageCount = Math.max(1, ...activeStages.map((s) => s.count));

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

  function renderRecordStatus(rec: OrgRecord) {
    if (isReadOnlyLive) {
      return (
        <span className="rounded-full bg-white/[0.04] px-2.5 py-0.5 text-[11.5px] text-[#f4f7fb] ring-1 ring-white/[0.08]">
          {rec.status}
        </span>
      );
    }
    return (
      <InlineEditPill
        value={rec.status}
        disabled={isPending}
        ariaLabel={`Edit status for ${rec.reference_code}`}
        onSave={(next) => handleSaveStatus(rec.id, next)}
      />
    );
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
              {isReadOnlyLive
                ? `Viewing live read-only telemetry from ${feedName} Admin`
                : "Viewing as Super Admin • Organization-level workspace"}
            </span>
          </div>
          <PillButton href="/dashboard" variant="secondary" icon="back" className="w-full sm:w-auto">
            Back to Super Admin Dashboard
          </PillButton>
        </DoubleBezel>
      )}

      <header className="animate-reveal flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <span className="w-fit rounded-full bg-[#2e200f] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f5a524] ring-1 ring-[#f5a524]/25">
            {isReadOnlyLive
              ? isHardwareWorkspace
                ? "Live hardware store feed"
                : isFoodWorkspace
                ? "Live culinary store feed"
                : "Live dealership feed"
              : "Organization workspace"}
          </span>
          <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-[#f4f7fb] sm:text-[34px]">
            {organization.dashboard_title}
          </h1>
          <p className="text-[14px] font-normal text-[#91a0b7]">
            {organization.dashboard_subtitle}
          </p>
        </div>

        {isLiveWorkspace && (
          <LiveSyncBadge
            live={live}
            streamStatus={streamStatus}
            refreshing={refreshing}
            onRefresh={refresh}
            adminLabel={adminLabel}
          />
        )}
      </header>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {isLiveOffline && (
          <DoubleBezel
            tone="amber"
            className="sm:col-span-2 xl:col-span-4"
            innerClassName="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
          >
            <p className="text-[13px] text-[#f4f7fb]">
              {feedName} live telemetry is offline (
              {live?.error ?? `unable to reach ${feedName} feed`}). Read-only lock remains active
              until connection resumes.
            </p>
            <button
              type="button"
              onClick={refresh}
              disabled={refreshing}
              className="cursor-pointer rounded-full bg-[#f5a524] px-3.5 py-1.5 text-[11px] font-semibold text-[#07101f]"
            >
              {refreshing ? "Retrying..." : "Retry sync"}
            </button>
          </DoubleBezel>
        )}
        {activeKpis.map((kpi, idx) => (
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
          innerClassName="flex flex-col gap-4 p-4 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[#f4f7fb]">
              {activeTableTitle}
            </h2>
            {isReadOnlyLive ? (
              <span className="rounded-full bg-white/[0.04] px-3 py-1 font-mono text-[10.5px] text-[#91a0b7] ring-1 ring-white/[0.06]">
                Read-only mirror
              </span>
            ) : (
              <PillButton
                variant="secondary"
                icon="plus"
                className="w-full sm:w-auto"
                onClick={() => {
                  setError(null);
                  setAddOpen(true);
                }}
              >
                Add Record
              </PillButton>
            )}
          </div>

          {/* Mobile Stacked Cards */}
          <div className="flex flex-col gap-3 md:hidden">
            {activeRecords.map((rec) => (
              <div
                key={rec.id}
                className="flex flex-col gap-2.5 rounded-[14px] bg-[#060c18] p-4 ring-1 ring-white/[0.06]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[12px] font-semibold text-[#f4f7fb]">
                    {rec.reference_code}
                  </span>
                  {renderRecordStatus(rec)}
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12px]">
                  <div className="min-w-0">
                    <p className="text-[9.5px] uppercase tracking-[0.14em] text-[#607089]">
                      {columns[1]}
                    </p>
                    <p className="truncate text-[#f4f7fb]">{rec.customer_name}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[9.5px] uppercase tracking-[0.14em] text-[#607089]">
                      {columns[3]}
                    </p>
                    <p className="truncate font-mono text-[#91a0b7]">{rec.owner_or_metric}</p>
                  </div>
                  <div className="col-span-2 min-w-0">
                    <p className="text-[9.5px] uppercase tracking-[0.14em] text-[#607089]">
                      {columns[2]}
                    </p>
                    <p className="truncate text-[#91a0b7]">{rec.item_label}</p>
                  </div>
                </div>
              </div>
            ))}
            {activeRecords.length === 0 && (
              <p className="rounded-[14px] bg-[#060c18] px-4 py-10 text-center text-[12px] text-[#607089] ring-1 ring-white/[0.06]">
                No operational records yet.
              </p>
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-[14px] bg-[#060c18] ring-1 ring-white/[0.06] md:block">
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
                {activeRecords.map((rec, idx) => (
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
                    <td className="px-4 py-3.5 font-mono text-[12px] text-[#91a0b7]">
                      {rec.owner_or_metric}
                    </td>
                    <td className="px-4 py-3.5 text-[#91a0b7]">{renderRecordStatus(rec)}</td>
                  </tr>
                ))}
                {activeRecords.length === 0 && (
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
              {isReadOnlyLive ? "Deal pipeline" : "Sales pipeline"}
            </h2>
            <span className="font-mono text-[11px] text-[#607089]">
              {isReadOnlyLive ? "Live mix" : "Funnel"}
            </span>
          </div>

          <div className="flex flex-col gap-3.5">
            {activeStages.map((stage, idx) => {
              const pct =
                stage.count === 0 ? 0 : Math.max(8, Math.round((stage.count / maxStageCount) * 86));
              return (
                <div key={stage.id} className="group flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-medium text-[#91a0b7]">
                      {stage.stage_name}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {!isReadOnlyLive && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleStepStage(stage, -1)}
                          aria-label={`Decrease ${stage.stage_name}`}
                          className="min-h-[28px] min-w-[28px] cursor-pointer rounded-full bg-white/[0.04] px-1.5 py-0.5 text-[11px] text-[#91a0b7] opacity-100 ring-1 ring-white/[0.06] transition-all duration-300 hover:text-[#f4f7fb] focus-visible:opacity-100 sm:min-h-0 sm:min-w-0 sm:text-[10px] sm:opacity-0 sm:group-hover:opacity-100"
                        >
                          −
                        </button>
                      )}
                      <span className="font-mono text-[12px] font-semibold tabular-nums text-[#f4f7fb]">
                        {stage.count}
                      </span>
                      {!isReadOnlyLive && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleStepStage(stage, 1)}
                          aria-label={`Increase ${stage.stage_name}`}
                          className="min-h-[28px] min-w-[28px] cursor-pointer rounded-full bg-white/[0.04] px-1.5 py-0.5 text-[11px] text-[#91a0b7] opacity-100 ring-1 ring-white/[0.06] transition-all duration-300 hover:text-[#f4f7fb] focus-visible:opacity-100 sm:min-h-0 sm:min-w-0 sm:text-[10px] sm:opacity-0 sm:group-hover:opacity-100"
                        >
                          +
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="h-[7px] w-full overflow-hidden rounded-full bg-[#132138] ring-1 ring-white/[0.04]">
                    {pct > 0 && (
                      <div
                        className="animate-bar h-[7px] rounded-full"
                        style={{
                          width: `${pct}%`,
                          animationDelay: `${320 + idx * 70}ms`,
                          backgroundColor: stage.color || "#f5a524",
                        }}
                      />
                    )}
                  </div>
                  {stage.detail && (
                    <span className="font-mono text-[10px] text-[#607089]">{stage.detail}</span>
                  )}
                </div>
              );
            })}
          </div>
        </DoubleBezel>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {activeSummaryPanels.map((panel, idx) => (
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

      {!isReadOnlyLive && (
        <ModalShell
          open={addOpen}
          onClose={() => setAddOpen(false)}
          eyebrow={organization.name}
          title={`Add ${organization.table_title} Record`}
        >
          <form action={handleAddRecord} className="flex flex-col gap-3.5">
            <input type="hidden" name="organization_id" value={organization.id} />
            <input type="hidden" name="slug" value={organization.slug} />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
        </ModalShell>
      )}
    </>
  );
}
