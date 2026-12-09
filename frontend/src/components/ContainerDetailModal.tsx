"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, ArrowRightLeft, Layers, MapPin, ShieldAlert, X } from "lucide-react";
import { api } from "@/lib/api";
import { TIER_BADGE_CLASSES } from "@/lib/colors";
import type { ContainerDetailResponse } from "@/lib/types";
import { PlotlyChart } from "./PlotlyChart";

interface ContainerDetailModalProps {
  containerId: number | null;
  epsMeters?: number;
  minSamples?: number;
  onClose: () => void;
  onSwitchContainer: (id: number) => void;
}

export function ContainerDetailModal({
  containerId,
  epsMeters = 800,
  minSamples = 4,
  onClose,
  onSwitchContainer,
}: ContainerDetailModalProps) {
  const [detail, setDetail] = useState<ContainerDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showUncorrected, setShowUncorrected] = useState(true);
  const [showEnvelope, setShowEnvelope] = useState(true);

  useEffect(() => {
    if (containerId === null) {
      setDetail(null);
      return;
    }
    let mounted = true;
    setLoading(true);
    setError(null);
    api
      .containerDetail(containerId, epsMeters, minSamples)
      .then((res) => {
        if (mounted) setDetail(res);
      })
      .catch((err: unknown) => {
        if (mounted) setError(err instanceof Error ? err.message : "Failed to load container");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [containerId, epsMeters, minSamples]);

  const timeSeriesTraces = useMemo(() => {
    if (!detail) return [];
    const fc = detail.series.fill_corrected;
    const fu = detail.series.fill_uncorrected;
    const traces: Record<string, unknown>[] = [];

    if (showEnvelope) {
      traces.push({
        type: "scatter",
        mode: "lines",
        x: fc.map((p) => p.date),
        y: fc.map((p) => p.max),
        name: "Upper Monotonic (Max)",
        line: { color: "rgba(6, 182, 212, 0.28)", width: 1 },
        connectgaps: false,
      });
      traces.push({
        type: "scatter",
        mode: "lines",
        x: fc.map((p) => p.date),
        y: fc.map((p) => p.min),
        name: "Lower Monotonic (Min)",
        fill: "tonexty",
        fillcolor: "rgba(6, 182, 212, 0.08)",
        line: { color: "rgba(6, 182, 212, 0.28)", width: 1 },
        connectgaps: false,
      });
    }

    if (showUncorrected) {
      traces.push({
        type: "scatter",
        mode: "lines",
        x: fu.map((p) => p.date),
        y: fu.map((p) => p.fill),
        name: "Fill % (UnCorrected)",
        line: { color: "rgba(148, 163, 184, 0.45)", width: 1.1, dash: "dot" },
      });
    }

    traces.push({
      type: "scatter",
      mode: "lines",
      x: fc.map((p) => p.date),
      y: fc.map((p) => p.fill),
      name: "Fill % (Corrected)",
      line: { color: "#10b981", width: 1.8 },
    });

    const recPts = fc.filter((p) => p.rec === 1);
    traces.push({
      type: "scatter",
      mode: "markers",
      x: recPts.map((p) => p.date),
      y: recPts.map((p) => p.fill),
      name: "Collection (Rec=1)",
      marker: { color: "#f43f5e", size: 7, symbol: "diamond" },
    });

    return traces;
  }, [detail, showUncorrected, showEnvelope]);

  const explainTraces = useMemo(() => {
    if (!detail) return [];
    const c = detail.container;
    const labels = [
      "Overflow Exposure (30%)",
      "Mean Fill Intensity (25%)",
      "Fill Velocity (20%)",
      "Pre-Collection 100% (15%)",
      "Collection Demand (10%)",
    ];
    const values = [
      c.contrib_overflow_exposure,
      c.contrib_mean_fill_intensity,
      c.contrib_fill_velocity,
      c.contrib_pre_collection_overflow,
      c.contrib_collection_demand,
    ];
    return [
      {
        type: "bar",
        orientation: "h",
        y: labels.reverse(),
        x: values.reverse(),
        marker: {
          color: ["#06b6d4", "#8b5cf6", "#3b82f6", "#f59e0b", "#f43f5e"],
        },
        text: values.map((v) => `+${v.toFixed(1)}`),
        textposition: "outside",
        hovertemplate: "%{y}: +%{x:.2f} pts<extra></extra>",
      },
    ];
  }, [detail]);

  if (containerId === null) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="glass-panel relative max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-3xl border border-slate-700/80 p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-5 top-5 rounded-xl border border-slate-700/70 bg-slate-900/80 p-2 text-slate-400 transition hover:border-emerald-500/40 hover:text-white"
          aria-label="Close Inspector"
        >
          <X className="h-4 w-4" />
        </button>

        {loading && (
          <div className="flex h-72 items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent" />
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-sm text-rose-300">
            {error}
          </div>
        )}

        {!loading && !error && detail && (
          <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col gap-3 pr-10 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="font-mono text-2xl font-bold text-white">
                    Container #{detail.container.container_id}
                  </h2>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                      TIER_BADGE_CLASSES[detail.container.hotspot_tier] ?? ""
                    }`}
                  >
                    {detail.container.hotspot_tier} Hotspot ({detail.container.hotspot_score})
                  </span>
                  <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-xs font-medium text-cyan-300">
                    {detail.container.cluster_id === -1
                      ? "DBSCAN Noise"
                      : `Cluster ${detail.container.cluster_id + 1}`}
                  </span>
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                    {detail.container.site_id} ({detail.container.latitude.toFixed(5)},{" "}
                    {detail.container.longitude.toFixed(5)})
                  </span>
                  <span>• {detail.container.waste_type}</span>
                  <span>• {detail.container.capacity_liters} L</span>
                  <span>
                    • Rank #{detail.container.hotspot_rank} of 484
                  </span>
                </p>
              </div>
            </div>

            {/* Co-located site partners */}
            {detail.co_located_containers.length > 0 && (
              <div className="rounded-2xl border border-cyan-500/25 bg-cyan-950/15 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-cyan-200">
                    <Layers className="h-4 w-4 text-cyan-400" />
                    <span>
                      Co-located at {detail.container.site_id} ({detail.container.site_container_count}{" "}
                      containers sharing this coordinate):
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {detail.co_located_containers.map((partner) => (
                      <button
                        key={partner.container_id}
                        type="button"
                        onClick={() => onSwitchContainer(partner.container_id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/35 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/20"
                      >
                        <ArrowRightLeft className="h-3 w-3" />
                        ID #{partner.container_id} ({partner.waste_type} • Score {partner.hotspot_score})
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Quick metrics grid */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { label: "Mean Fill", val: `${detail.container.mean_fill}%` },
                { label: "Clamped 100%", val: `${detail.container.pct_clamped_100}%` },
                { label: "Fill Velocity", val: `${detail.container.avg_fill_rate_per_day}%/d` },
                {
                  label: "Collections (Corr/Unc)",
                  val: `${detail.container.total_collections_corrected} / ${detail.container.total_collections_uncorrected}`,
                },
                {
                  label: "Pre-Col 100%",
                  val: `${detail.container.pct_collections_at_100}%`,
                },
                {
                  label: "Data Quality",
                  val: `${detail.container.data_quality_score}/100`,
                },
              ].map((m) => (
                <div key={m.label} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  <div className="text-[11px] text-slate-400">{m.label}</div>
                  <div className="mt-1 font-mono text-sm font-bold text-white">{m.val}</div>
                </div>
              ))}
            </div>

            {/* Time series plot */}
            <div className="rounded-2xl border border-slate-800/80 bg-slate-950/40 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Fill-Level Telemetry &amp; Collection Events ({detail.container.fill_rows_corrected.toLocaleString()} readings)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Values jump 83% → 100% due to sensor top-end clamping; cycles segmented via Rec=1 boundaries.
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                    <input
                      type="checkbox"
                      checked={showEnvelope}
                      onChange={(e) => setShowEnvelope(e.target.checked)}
                      className="accent-cyan-400"
                    />
                    Max/Min Envelope
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                    <input
                      type="checkbox"
                      checked={showUncorrected}
                      onChange={(e) => setShowUncorrected(e.target.checked)}
                      className="accent-slate-400"
                    />
                    Overlay UnCorrected
                  </label>
                </div>
              </div>
              <PlotlyChart
                data={timeSeriesTraces}
                height={320}
                layout={{
                  margin: { t: 16, r: 16, b: 40, l: 48 },
                  yaxis: { title: { text: "Fill (%)" }, range: [-4, 108] },
                  legend: { orientation: "h", y: 1.14 },
                }}
              />
            </div>

            {/* Explainability + Data quality flags */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-800/80 bg-slate-950/40 p-4">
                <h3 className="text-sm font-semibold text-white">
                  Explainable Hotspot Score Breakdown ({detail.container.hotspot_score} / 100)
                </h3>
                <p className="mb-2 text-xs text-slate-400">
                  Exact weighted feature contributions summed into the hotspot priority score.
                </p>
                <PlotlyChart
                  data={explainTraces}
                  height={230}
                  layout={{
                    margin: { t: 10, r: 44, b: 36, l: 175 },
                    xaxis: { title: { text: "Score Contribution (pts)" }, range: [0, 35] },
                  }}
                />
              </div>

              <div className="rounded-2xl border border-slate-800/80 bg-slate-950/40 p-4">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber-400" />
                  <h3 className="text-sm font-semibold text-white">Container Cleaning &amp; Quality Audit</h3>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-2.5">
                    <span className="text-slate-400">Prefix Truncated (Corr vs Unc)</span>
                    <div className="mt-0.5 font-mono font-semibold text-slate-100">
                      {detail.container.is_prefix_truncated
                        ? `Yes (${detail.container.fill_rows_uncorrected - detail.container.fill_rows_corrected} rows dropped)`
                        : "No (Identical history)"}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-2.5">
                    <span className="text-slate-400">Non-Monotonic Cidx Jumps</span>
                    <div className="mt-0.5 font-mono font-semibold text-amber-300">
                      {detail.container.cidx_non_monotonic} jumps / {detail.container.cidx_gaps} gaps
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-2.5">
                    <span className="text-slate-400">Trailing OOB End_Pointer</span>
                    <div className="mt-0.5 font-mono font-semibold text-slate-100">
                      {detail.container.oob_end_pointer} guarded
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-2.5">
                    <span className="text-slate-400">Duplicate Timestamps</span>
                    <div className="mt-0.5 font-mono font-semibold text-slate-100">
                      {detail.container.duplicate_timestamps} resolved
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-2.5">
                    <span className="text-slate-400">Unlogged Drops (&gt;=30pp)</span>
                    <div className="mt-0.5 font-mono font-semibold text-cyan-300">
                      {detail.container.unlogged_drop_rate_corrected}% (vs {detail.container.unlogged_drop_rate_uncorrected}% Unc)
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-2.5">
                    <span className="text-slate-400">Max Outage / Flatline</span>
                    <div className="mt-0.5 font-mono font-semibold text-slate-100">
                      {detail.container.max_gap_days}d gap / {detail.container.max_flatline_run} run
                    </div>
                  </div>
                </div>
                <p className="mt-3 flex items-start gap-1.5 text-[11px] text-slate-400">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  Cycle boundaries for this container were derived using cumulative Rec==1 flags rather than raw Cidx values.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
