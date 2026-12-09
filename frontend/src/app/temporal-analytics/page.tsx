"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Activity, AlertCircle, Calendar, Clock, Timer } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { KpiCard } from "@/components/KpiCard";
import { PlotlyChart } from "@/components/PlotlyChart";
import { ApiErrorBanner, DashboardSkeleton } from "@/components/LoadingSkeleton";
import { api } from "@/lib/api";
import type { TemporalResponse } from "@/lib/types";

export default function TemporalAnalyticsPage() {
  const [data, setData] = useState<TemporalResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [heatmapMetric, setHeatmapMetric] = useState<"mean_fill" | "clamped_pct">("mean_fill");
  const [trendMode, setTrendMode] = useState<"waste_type" | "corr_vs_uncorr">("waste_type");

  const loadData = () => {
    setLoading(true);
    setError(null);
    api
      .temporal()
      .then((res) => setData(res))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "Failed to load temporal analytics")
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const heatmapTraces = useMemo(() => {
    if (!data) return [];
    const z =
      heatmapMetric === "mean_fill" ? data.dow_hour_mean_fill : data.dow_hour_clamped_pct;
    const hours = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);
    return [
      {
        type: "heatmap",
        x: hours,
        y: data.dow_names,
        z,
        colorscale:
          heatmapMetric === "mean_fill"
            ? [
                [0, "#06121e"],
                [0.4, "#0e7490"],
                [0.75, "#10b981"],
                [1, "#f43f5e"],
              ]
            : [
                [0, "#06121e"],
                [0.4, "#0284c7"],
                [0.75, "#f59e0b"],
                [1, "#f43f5e"],
              ],
        hovertemplate:
          "%{y} at %{x}<br>" +
          (heatmapMetric === "mean_fill" ? "Mean Fill: %{z:.2f}%" : "Clamped 100% Share: %{z:.2f}%") +
          "<extra></extra>",
        colorbar: {
          title: {
            text: heatmapMetric === "mean_fill" ? "Fill %" : "100% Rate %",
            font: { color: "#cbd5e1", size: 11 },
          },
          tickfont: { color: "#94a3b8", size: 10 },
        },
      },
    ];
  }, [data, heatmapMetric]);

  const monthlyTraces = useMemo(() => {
    if (!data) return [];
    if (trendMode === "waste_type") {
      const paper = data.monthly_by_waste_type.filter((d) => d.waste_type === "Paper & Cardboard");
      const mixed = data.monthly_by_waste_type.filter((d) => d.waste_type === "Mixed Packaging");
      return [
        {
          type: "scatter",
          mode: "lines+markers",
          x: paper.map((d) => d.month),
          y: paper.map((d) => d.mean_fill),
          name: "Paper & Cardboard Mean Fill %",
          line: { color: "#10b981", width: 2.5 },
          marker: { size: 5 },
        },
        {
          type: "scatter",
          mode: "lines+markers",
          x: mixed.map((d) => d.month),
          y: mixed.map((d) => d.mean_fill),
          name: "Mixed Packaging Mean Fill %",
          line: { color: "#06b6d4", width: 2.5 },
          marker: { size: 5 },
        },
      ];
    }
    return [
      {
        type: "scatter",
        mode: "lines+markers",
        x: data.monthly_series.map((d) => d.month),
        y: data.monthly_series.map((d) => d.mean_fill),
        name: "Corrected Mean Fill %",
        line: { color: "#10b981", width: 2.5 },
      },
      {
        type: "scatter",
        mode: "lines",
        x: data.monthly_series.map((d) => d.month),
        y: data.monthly_series.map((d) => d.mean_fill_uncorrected),
        name: "UnCorrected Mean Fill %",
        line: { color: "#94a3b8", width: 2, dash: "dot" },
      },
    ];
  }, [data, trendMode]);

  const fillHistTraces = useMemo(() => {
    if (!data) return [];
    const h = data.fill_histogram;
    return [
      {
        type: "bar",
        x: h.map((p) => p.fill),
        y: h.map((p) => p.count_corrected),
        name: "Corrected Reading Count",
        marker: {
          color: h.map((p) =>
            p.fill === 100
              ? "#f43f5e"
              : p.is_clamping_gap
                ? "rgba(244, 63, 94, 0.25)"
                : p.fill >= 80
                  ? "#f59e0b"
                  : "#10b981"
          ),
        },
        hovertemplate: "Fill %{x}%: %{y:,} readings<extra></extra>",
      },
    ];
  }, [data]);

  const dowTraces = useMemo(() => {
    if (!data) return [];
    return [
      {
        type: "bar",
        x: data.dow_summary.map((d) => d.day),
        y: data.dow_summary.map((d) => d.collections),
        name: "Collections (Corrected)",
        marker: { color: "#06b6d4" },
      },
      {
        type: "scatter",
        mode: "lines+markers",
        x: data.dow_summary.map((d) => d.day),
        y: data.dow_summary.map((d) => d.mean_fill),
        name: "Mean Fill %",
        yaxis: "y2",
        line: { color: "#10b981", width: 2.5 },
        marker: { size: 7 },
      },
    ];
  }, [data]);

  const hourlyColTraces = useMemo(() => {
    if (!data) return [];
    const hrs = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, "0")}:00`);
    return [
      {
        type: "bar",
        x: hrs,
        y: data.hourly_collection_counts,
        name: "Collection Events by Hour",
        marker: { color: "rgba(16, 185, 129, 0.8)" },
      },
    ];
  }, [data]);

  const intervalTraces = useMemo(() => {
    if (!data) return [];
    return [
      {
        type: "bar",
        x: data.collection_interval_distribution.map((b) => b.bin),
        y: data.collection_interval_distribution.map((b) => b.corrected),
        name: "Corrected Intervals",
        marker: { color: "#10b981" },
      },
      {
        type: "bar",
        x: data.collection_interval_distribution.map((b) => b.bin),
        y: data.collection_interval_distribution.map((b) => b.uncorrected),
        name: "UnCorrected Intervals",
        marker: { color: "rgba(148, 163, 184, 0.45)" },
      },
    ];
  }, [data]);

  return (
    <AppShell
      title="Temporal Analytics & Sensor Dynamics"
      badge="Dashboard 03 • Time-Series Intelligence"
      subtitle="Multi-year seasonality, day-hour overflow heatmaps, collection cadence distributions, and sensor top-end clamping analysis (2021–2023)."
    >
      {loading && <DashboardSkeleton />}
      {!loading && error && <ApiErrorBanner message={error} onRetry={loadData} />}

      {!loading && !error && data && (
        <div className="space-y-6">
          {/* KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              title="Corrected Fill Readings"
              value={data.audit_summary.corrected_readings}
              compact
              subtitle="Clean deduplicated telemetry records"
              icon={Activity}
              accent="emerald"
            />
            <KpiCard
              title="Median Collection Interval"
              value={data.audit_summary.interval_stats_corrected.median}
              decimals={2}
              suffix=" days"
              subtitle={`Mean ${data.audit_summary.interval_stats_corrected.mean}d • p90 ${data.audit_summary.interval_stats_corrected.p90}d`}
              icon={Timer}
              accent="cyan"
            />
            <KpiCard
              title="Missing Values 84–99%"
              value={data.audit_summary.missing_84_99_count}
              subtitle="Preserved sensor clamping jump (83% → 100%)"
              icon={AlertCircle}
              accent="amber"
            />
            <KpiCard
              title="Telemetry Outages >30d"
              value={data.audit_summary.gaps_gt_30d}
              subtitle={`${data.audit_summary.gaps_gt_7d} gaps >7d • Max flatline ${data.audit_summary.max_flatline_run} (#${data.audit_summary.max_flatline_cid})`}
              icon={Clock}
              accent="rose"
            />
          </div>

          {/* 7x24 Heatmap */}
          <div className="glass-panel rounded-2xl p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-white">
                  7 × 24 Day-of-Week &amp; Hour-of-Day Fill Pattern
                </h2>
                <p className="text-xs text-slate-400">
                  Hourly sensor patterns computed across all{" "}
                  {data.audit_summary.corrected_readings.toLocaleString()} clean Corrected readings.
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950/70 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setHeatmapMetric("mean_fill")}
                  className={`rounded-lg px-3 py-1 font-medium transition ${
                    heatmapMetric === "mean_fill"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Mean Fill %
                </button>
                <button
                  type="button"
                  onClick={() => setHeatmapMetric("clamped_pct")}
                  className={`rounded-lg px-3 py-1 font-medium transition ${
                    heatmapMetric === "clamped_pct"
                      ? "bg-rose-500/20 text-rose-300"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Clamped 100% Rate
                </button>
              </div>
            </div>
            <PlotlyChart
              data={heatmapTraces}
              height={320}
              layout={{
                margin: { t: 14, r: 24, b: 44, l: 56 },
                yaxis: { autorange: "reversed" },
              }}
            />
          </div>

          {/* Monthly Trend + Fill 0..100 Histogram */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="glass-panel rounded-2xl p-5 lg:col-span-6">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Monthly Fill Trajectory (2021–2023)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Compare waste streams or Corrected vs UnCorrected series over 34 months.
                  </p>
                </div>
                <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950/70 p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setTrendMode("waste_type")}
                    className={`rounded-lg px-2.5 py-1 font-medium transition ${
                      trendMode === "waste_type"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "text-slate-400"
                    }`}
                  >
                    By Waste Type
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrendMode("corr_vs_uncorr")}
                    className={`rounded-lg px-2.5 py-1 font-medium transition ${
                      trendMode === "corr_vs_uncorr"
                        ? "bg-cyan-500/20 text-cyan-300"
                        : "text-slate-400"
                    }`}
                  >
                    Corr vs Unc
                  </button>
                </div>
              </div>
              <PlotlyChart
                data={monthlyTraces}
                height={320}
                layout={{
                  margin: { t: 20, r: 16, b: 48, l: 48 },
                  yaxis: { title: { text: "Mean Fill (%)" } },
                  legend: { orientation: "h", y: 1.13 },
                }}
              />
            </div>

            <div className="glass-panel rounded-2xl p-5 lg:col-span-6">
              <h2 className="text-base font-semibold text-white">
                Fill Value Distribution (0–100%) &amp; Clamping Gap (84–99%)
              </h2>
              <p className="mb-3 text-xs text-slate-400">
                Exact reading counts per integer fill %. Note 0 readings in 84–99% and spike at 100%.
              </p>
              <PlotlyChart
                data={fillHistTraces}
                height={320}
                layout={{
                  margin: { t: 20, r: 16, b: 48, l: 56 },
                  xaxis: { title: { text: "Fill Reading (%)" }, range: [-1, 102] },
                  yaxis: { title: { text: "Reading Count" } },
                  shapes: [
                    {
                      type: "rect",
                      xref: "x",
                      yref: "paper",
                      x0: 83.5,
                      x1: 99.5,
                      y0: 0,
                      y1: 1,
                      fillcolor: "rgba(244, 63, 94, 0.10)",
                      line: { color: "rgba(244, 63, 94, 0.5)", width: 1, dash: "dot" },
                    },
                  ],
                  annotations: [
                    {
                      x: 91.5,
                      y: 0.9,
                      xref: "x",
                      yref: "paper",
                      text: "84–99% Absent<br>(0 readings)",
                      showarrow: false,
                      font: { color: "#fda4af", size: 10 },
                    },
                  ],
                }}
              />
            </div>
          </div>

          {/* Day-of-Week + Hourly Dispatch + Interval Histogram */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="glass-panel rounded-2xl p-5">
              <div className="mb-2 flex items-center gap-2">
                <Calendar className="h-4 w-4 text-cyan-400" />
                <h2 className="text-sm font-semibold text-white">Day-of-Week Collections &amp; Fill</h2>
              </div>
              <PlotlyChart
                data={dowTraces}
                height={280}
                layout={{
                  margin: { t: 20, r: 48, b: 40, l: 48 },
                  yaxis: { title: { text: "Collections" } },
                  yaxis2: {
                    title: { text: "Mean Fill %", font: { color: "#10b981", size: 11 } },
                    overlaying: "y",
                    side: "right",
                    showgrid: false,
                  },
                  legend: { orientation: "h", y: 1.15 },
                }}
              />
            </div>

            <div className="glass-panel rounded-2xl p-5">
              <h2 className="mb-2 text-sm font-semibold text-white">
                Collection Hour-of-Day Dispatch Profile
              </h2>
              <PlotlyChart
                data={hourlyColTraces}
                height={280}
                layout={{
                  margin: { t: 20, r: 14, b: 48, l: 50 },
                  xaxis: { title: { text: "Hour of Collection Timestamp" }, tickangle: -45 },
                  yaxis: { title: { text: "Collection Count" } },
                }}
              />
            </div>

            <div className="glass-panel rounded-2xl p-5">
              <h2 className="mb-2 text-sm font-semibold text-white">
                Inter-Collection Interval Distribution
              </h2>
              <PlotlyChart
                data={intervalTraces}
                height={280}
                layout={{
                  barmode: "group",
                  margin: { t: 20, r: 14, b: 48, l: 50 },
                  xaxis: { title: { text: "Days Between Collections" } },
                  yaxis: { title: { text: "Cycle Count" } },
                  legend: { orientation: "h", y: 1.15 },
                }}
              />
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
