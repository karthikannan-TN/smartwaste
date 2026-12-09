"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Cpu, GitCompare, ShieldCheck, Sliders } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { KpiCard } from "@/components/KpiCard";
import { PlotlyChart } from "@/components/PlotlyChart";
import { ApiErrorBanner, DashboardSkeleton } from "@/components/LoadingSkeleton";
import { api } from "@/lib/api";
import type { ModelAnalysisResponse } from "@/lib/types";

export default function ModelAnalysisPage() {
  const [data, setData] = useState<ModelAnalysisResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedMs, setSelectedMs] = useState<number>(4);

  const loadData = () => {
    setLoading(true);
    setError(null);
    api
      .modelAnalysis()
      .then((res) => setData(res))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "Failed to load model analysis")
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const kDistTraces = useMemo(() => {
    if (!data) return [];
    const colors: Record<string, string> = {
      "k=2": "#64748b",
      "k=3": "#06b6d4",
      "k=4": "#10b981",
      "k=5": "#f59e0b",
      "k=6": "#f43f5e",
    };
    return Object.entries(data.k_distance_curves).map(([kLabel, arr]) => ({
      type: "scatter",
      mode: "lines",
      x: data.k_distance_indices,
      y: arr,
      name: kLabel,
      line: { color: colors[kLabel] ?? "#10b981", width: kLabel === "k=4" ? 3 : 1.7 },
    }));
  }, [data]);

  const silHeatmapTraces = useMemo(() => {
    if (!data) return [];
    const epsList = data.eps_grid_meters;
    const msList = data.min_samples_grid;
    const z = msList.map((ms) =>
      epsList.map((eps) => {
        const row = data.sensitivity_grid.find(
          (r) => r.eps_meters === eps && r.min_samples === ms
        );
        return row?.site_silhouette ?? null;
      })
    );
    return [
      {
        type: "heatmap",
        x: epsList.map((e) => `${e}m`),
        y: msList.map((m) => `ms=${m}`),
        z,
        colorscale: [
          [0, "#09111e"],
          [0.35, "#0e7490"],
          [0.75, "#10b981"],
          [1, "#34d399"],
        ],
        zmin: 0,
        zmax: 0.8,
        hovertemplate: "ε=%{x}, %{y}<br>Silhouette: %{z:.3f}<extra></extra>",
      },
    ];
  }, [data]);

  const dedupVsNaiveTraces = useMemo(() => {
    if (!data) return [];
    const rows = data.sensitivity_grid.filter((r) => r.min_samples === selectedMs);
    return [
      {
        type: "scatter",
        mode: "lines+markers",
        x: rows.map((r) => r.eps_meters),
        y: rows.map((r) => r.site_clusters),
        name: "Site-Deduplicated Clusters (244 sites)",
        line: { color: "#10b981", width: 2.6 },
        marker: { size: 7 },
      },
      {
        type: "scatter",
        mode: "lines+markers",
        x: rows.map((r) => r.eps_meters),
        y: rows.map((r) => r.naive_clusters),
        name: "Naive Container-Level Clusters (484 rows)",
        line: { color: "#06b6d4", width: 2.2, dash: "dash" },
        marker: { size: 6 },
      },
      {
        type: "bar",
        x: rows.map((r) => r.eps_meters),
        y: rows.map((r) => r.site_noise_pct),
        name: "Site Noise (%)",
        yaxis: "y2",
        marker: { color: "rgba(244, 63, 94, 0.25)", line: { color: "rgba(244, 63, 94, 0.6)", width: 1 } },
      },
    ];
  }, [data, selectedMs]);

  const robustnessDistTraces = useMemo(() => {
    if (!data) return { avgDist: [], spearman: [] };
    return {
      avgDist: [
        {
          type: "bar",
          x: data.robustness.avg_dist_distribution.map((b) => b.bin),
          y: data.robustness.avg_dist_distribution.map((b) => b.corrected),
          name: "Corrected Avg_Dist",
          marker: { color: "#10b981" },
        },
        {
          type: "bar",
          x: data.robustness.avg_dist_distribution.map((b) => b.bin),
          y: data.robustness.avg_dist_distribution.map((b) => b.uncorrected),
          name: "UnCorrected Avg_Dist",
          marker: { color: "rgba(148, 163, 184, 0.45)" },
        },
      ],
      spearman: [
        {
          type: "bar",
          x: data.robustness.spearman_distribution.map((b) => b.bin),
          y: data.robustness.spearman_distribution.map((b) => b.corrected),
          name: "Corrected Spearman",
          marker: { color: "#06b6d4" },
        },
        {
          type: "bar",
          x: data.robustness.spearman_distribution.map((b) => b.bin),
          y: data.robustness.spearman_distribution.map((b) => b.uncorrected),
          name: "UnCorrected Spearman",
          marker: { color: "rgba(244, 63, 94, 0.45)" },
        },
      ],
    };
  }, [data]);

  const tierStackTraces = useMemo(() => {
    if (!data) return [];
    const tb = data.tier_component_breakdown;
    return [
      {
        type: "bar",
        name: "Overflow Exposure (30%)",
        x: tb.map((t) => t.tier),
        y: tb.map((t) => t.overflow_exposure),
        marker: { color: "#f43f5e" },
      },
      {
        type: "bar",
        name: "Mean Fill Intensity (25%)",
        x: tb.map((t) => t.tier),
        y: tb.map((t) => t.mean_fill_intensity),
        marker: { color: "#f59e0b" },
      },
      {
        type: "bar",
        name: "Fill Velocity (20%)",
        x: tb.map((t) => t.tier),
        y: tb.map((t) => t.fill_velocity),
        marker: { color: "#10b981" },
      },
      {
        type: "bar",
        name: "Pre-Collection 100% (15%)",
        x: tb.map((t) => t.tier),
        y: tb.map((t) => t.pre_collection_overflow),
        marker: { color: "#06b6d4" },
      },
      {
        type: "bar",
        name: "Collection Demand (10%)",
        x: tb.map((t) => t.tier),
        y: tb.map((t) => t.collection_demand),
        marker: { color: "#8b5cf6" },
      },
    ];
  }, [data]);

  const corrTraces = useMemo(() => {
    if (!data) return [];
    const fd = [...data.feature_diagnostics].reverse();
    return [
      {
        type: "bar",
        orientation: "h",
        y: fd.map((f) => f.label),
        x: fd.map((f) => f.pearson_with_hotspot),
        name: "Pearson r",
        marker: { color: "#10b981" },
      },
      {
        type: "bar",
        orientation: "h",
        y: fd.map((f) => f.label),
        x: fd.map((f) => f.spearman_with_hotspot),
        name: "Spearman ρ",
        marker: { color: "#06b6d4" },
      },
    ];
  }, [data]);

  const defaultRow = data?.sensitivity_grid.find(
    (r) => r.eps_meters === 800 && r.min_samples === 4
  );

  return (
    <AppShell
      title="Model Analysis, Parameter Sensitivity & Robustness"
      badge="Dashboard 05 • ML Diagnostics & Audit"
      subtitle="Haversine k-distance curves, ε × min_samples sensitivity grid, Site-Deduplicated vs Naive DBSCAN verification, and Corrected vs UnCorrected data-quality audit."
    >
      {loading && <DashboardSkeleton />}
      {!loading && error && <ApiErrorBanner message={error} onRetry={loadData} />}

      {!loading && !error && data && (
        <div className="space-y-6">
          {/* KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              title="Default Silhouette (ε=800m, ms=4)"
              value={defaultRow?.site_silhouette ?? 0}
              decimals={4}
              subtitle={`${defaultRow?.site_clusters ?? 0} clusters • ${defaultRow?.site_noise_pct ?? 0}% site noise`}
              icon={Cpu}
              accent="emerald"
            />
            <KpiCard
              title="Median k=4 NN Distance"
              value={data.k_distance_summary.find((x) => x.k === 4)?.median_m ?? 0}
              decimals={1}
              suffix=" m"
              subtitle={`p75: ${data.k_distance_summary.find((x) => x.k === 4)?.p75_m ?? 0} m across 244 sites`}
              icon={Sliders}
              accent="cyan"
            />
            <KpiCard
              title="Negative Spearman Reduced"
              value={Number(data.robustness.corrected.spearman_negative_count ?? 0)}
              subtitle={`Down from ${Number(data.robustness.uncorrected.spearman_negative_count ?? 0).toLocaleString()} in UnCorrected`}
              icon={GitCompare}
              accent="amber"
            />
            <KpiCard
              title="Cleaning Rules Enforced"
              value={data.cleaning_decisions.length}
              subtitle={`${Number(data.robustness.corrected.cidx_non_monotonic ?? 0).toLocaleString()} Cidx jumps bypassed`}
              icon={ShieldCheck}
              accent="rose"
            />
          </div>

          {/* K-Distance Elbow + Silhouette Heatmap */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="glass-panel rounded-2xl p-5 lg:col-span-6">
              <h2 className="text-base font-semibold text-white">
                Haversine k-Distance Elbow Curve (244 Unique Sites)
              </h2>
              <p className="mb-3 text-xs text-slate-400">
                Sorted nearest-neighbor distances (k = 2..6). Elbow knee around 500–1,000 m supports ε = 800 m.
              </p>
              <PlotlyChart
                data={kDistTraces}
                height={330}
                layout={{
                  margin: { t: 24, r: 18, b: 48, l: 56 },
                  xaxis: { title: { text: "Stations Sorted by k-NN Distance (1–244)" } },
                  yaxis: { title: { text: "Haversine Distance (meters)" } },
                  shapes: [
                    {
                      type: "line",
                      xref: "paper",
                      x0: 0,
                      x1: 1,
                      y0: 800,
                      y1: 800,
                      line: { color: "#10b981", width: 1.5, dash: "dot" },
                    },
                  ],
                  legend: { orientation: "h", y: 1.14 },
                }}
              />
            </div>

            <div className="glass-panel rounded-2xl p-5 lg:col-span-6">
              <h2 className="text-base font-semibold text-white">
                DBSCAN Silhouette Score Grid (ε × min_samples)
              </h2>
              <p className="mb-3 text-xs text-slate-400">
                Haversine silhouette score across 36 parameter combinations on the 244 unique sites.
              </p>
              <PlotlyChart
                data={silHeatmapTraces}
                height={330}
                layout={{
                  margin: { t: 24, r: 24, b: 48, l: 56 },
                  xaxis: { title: { text: "Radius ε (meters)" } },
                }}
              />
            </div>
          </div>

          {/* Site-Deduplicated vs Naive Container-Level Comparison */}
          <div className="glass-panel rounded-2xl p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Parameter Sensitivity: Site-Deduplicated (244) vs Naive Container-Level (484) DBSCAN
                </h2>
                <p className="text-xs text-slate-400">
                  Naive container-level clustering inflates point density at paired stations, creating spurious clusters.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-400">min_samples:</span>
                {data.min_samples_grid.map((ms) => (
                  <button
                    key={ms}
                    type="button"
                    onClick={() => setSelectedMs(ms)}
                    className={`rounded-lg px-2.5 py-1 font-mono font-semibold transition ${
                      selectedMs === ms
                        ? "bg-emerald-500/25 text-emerald-300 border border-emerald-500/40"
                        : "border border-slate-800 bg-slate-950/70 text-slate-400 hover:text-white"
                    }`}
                  >
                    {ms}
                  </button>
                ))}
              </div>
            </div>
            <PlotlyChart
              data={dedupVsNaiveTraces}
              height={320}
              layout={{
                margin: { t: 24, r: 54, b: 48, l: 50 },
                xaxis: { title: { text: "Radius ε (meters)" } },
                yaxis: { title: { text: "Cluster Count" } },
                yaxis2: {
                  title: { text: "Site Noise (%)", font: { color: "#fda4af", size: 11 } },
                  overlaying: "y",
                  side: "right",
                  showgrid: false,
                  range: [0, 100],
                },
                legend: { orientation: "h", y: 1.14 },
              }}
            />
          </div>

          {/* Explainable Hotspot Diagnostics */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="glass-panel rounded-2xl p-5 lg:col-span-6">
              <h2 className="text-base font-semibold text-white">
                Hotspot Score Feature Correlations
              </h2>
              <p className="mb-3 text-xs text-slate-400">
                Empirical Pearson r and Spearman ρ between engineered metrics and composite Hotspot Score across all 484 containers.
              </p>
              <PlotlyChart
                data={corrTraces}
                height={320}
                layout={{
                  barmode: "group",
                  margin: { t: 24, r: 20, b: 44, l: 195 },
                  xaxis: { title: { text: "Correlation with Hotspot Score" }, range: [-0.2, 1.05] },
                  legend: { orientation: "h", y: 1.14 },
                }}
              />
            </div>

            <div className="glass-panel rounded-2xl p-5 lg:col-span-6">
              <h2 className="text-base font-semibold text-white">
                Explainable Component Breakdown by Hotspot Tier
              </h2>
              <p className="mb-3 text-xs text-slate-400">
                Mean weighted point contributions across Critical, High, Moderate, and Low containers.
              </p>
              <PlotlyChart
                data={tierStackTraces}
                height={320}
                layout={{
                  barmode: "stack",
                  margin: { t: 24, r: 16, b: 44, l: 50 },
                  yaxis: { title: { text: "Mean Score Contribution (pts)" } },
                  legend: { orientation: "h", y: 1.16 },
                }}
              />
            </div>
          </div>

          {/* Hotspot Formula & Empirical Quantile Cutoffs */}
          <div className="glass-panel rounded-2xl p-5">
            <h2 className="text-base font-semibold text-white">
              Explainable Hotspot Score Formula &amp; Quantile Tier Boundaries
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Weighted composite across 5 operational risk dimensions. Because chronically full containers
              exhibit low per-cycle fill growth while high-turnover containers exhibit lower chronic fill,
              no single container maximizes all five components simultaneously (empirical max = 74.58 on
              Container #6888). Tiers use empirical distribution quantiles (p85 / p60 / p30).
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {[
                {
                  label: "Overflow Exposure (30%)",
                  desc: "Share of readings ≥ 80% (captures 100% clamped saturation)",
                },
                {
                  label: "Mean Fill Intensity (25%)",
                  desc: "Long-run baseline fullness (mean Fill / 100)",
                },
                {
                  label: "Fill Velocity (20%)",
                  desc: "Cycle fill accumulation rate %/day (p95-capped normalization)",
                },
                {
                  label: "Pre-Collection 100% (15%)",
                  desc: "Share of collections where bin hit 100% prior to pickup",
                },
                {
                  label: "Collection Demand (10%)",
                  desc: "Pickup frequency / month (p95-capped normalization)",
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs"
                >
                  <div className="font-mono font-semibold text-emerald-300">{item.label}</div>
                  <p className="mt-1 text-[11px] text-slate-400">{item.desc}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <span className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1 font-mono text-rose-300">
                Critical (Top 15%): ≥ {data.hotspot_weights.Critical}
              </span>
              <span className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1 font-mono text-amber-300">
                High (p60–p85): {data.hotspot_weights.High} – {(data.hotspot_weights.Critical - 0.01).toFixed(2)}
              </span>
              <span className="rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-3 py-1 font-mono text-cyan-300">
                Moderate (p30–p60): {data.hotspot_weights.Moderate} – {(data.hotspot_weights.High - 0.01).toFixed(2)}
              </span>
              <span className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 font-mono text-emerald-300">
                Low (&lt; p30): &lt; {data.hotspot_weights.Moderate}
              </span>
            </div>
          </div>

          {/* Corrected vs UnCorrected Robustness Histograms */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="glass-panel rounded-2xl p-5">
              <h2 className="text-base font-semibold text-white">
                Cycle Quality Robustness: Avg_Dist (Corrected vs UnCorrected)
              </h2>
              <p className="mb-3 text-xs text-slate-400">
                Higher Avg_Dist indicates tighter monotonic fill envelopes between collections.
              </p>
              <PlotlyChart
                data={robustnessDistTraces.avgDist}
                height={290}
                layout={{
                  barmode: "group",
                  margin: { t: 20, r: 16, b: 54, l: 50 },
                  xaxis: { title: { text: "Avg_Dist Bin" }, tickangle: -45 },
                  yaxis: { title: { text: "Cycle Count" } },
                  legend: { orientation: "h", y: 1.14 },
                }}
              />
            </div>

            <div className="glass-panel rounded-2xl p-5">
              <h2 className="text-base font-semibold text-white">
                Cycle Monotonicity: Spearman × 100 (Corrected vs UnCorrected)
              </h2>
              <p className="mb-3 text-xs text-slate-400">
                Correction removes missed/spurious collection boundaries that caused negative Spearman correlations.
              </p>
              <PlotlyChart
                data={robustnessDistTraces.spearman}
                height={290}
                layout={{
                  barmode: "group",
                  margin: { t: 20, r: 16, b: 54, l: 50 },
                  xaxis: { title: { text: "Spearman × 100 Bin" }, tickangle: -45 },
                  yaxis: { title: { text: "Cycle Count" } },
                  legend: { orientation: "h", y: 1.14 },
                }}
              />
            </div>
          </div>

          {/* Largest Corrected vs UnCorrected Container Shifts */}
          <div className="glass-panel rounded-2xl p-5">
            <h2 className="text-base font-semibold text-white">
              Top-15 Containers by Corrected vs UnCorrected Collection Shift
            </h2>
            <p className="mb-3 text-xs text-slate-400">
              Demonstrates how prefix truncation (52 containers) and boundary correction shift event counts and cycle quality metrics.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-4">Container</th>
                    <th className="py-2 pr-4">Waste Type</th>
                    <th className="py-2 pr-4">Collections (Corr / Unc)</th>
                    <th className="py-2 pr-4">Delta</th>
                    <th className="py-2 pr-4">Avg_Dist (Corr / Unc)</th>
                    <th className="py-2 pr-4">Spearman (Corr / Unc)</th>
                    <th className="py-2 text-right">Prefix Truncated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {data.collection_shift_examples.map((row) => (
                    <tr key={row.container_id} className="hover:bg-slate-900/50">
                      <td className="py-2 pr-4 font-mono font-bold text-emerald-300">
                        #{row.container_id}
                      </td>
                      <td className="py-2 pr-4 text-slate-200">{row.waste_type}</td>
                      <td className="py-2 pr-4 font-mono text-slate-300">
                        {row.total_collections_corrected} / {row.total_collections_uncorrected}
                      </td>
                      <td
                        className={`py-2 pr-4 font-mono font-semibold ${
                          row.collection_delta >= 0 ? "text-cyan-300" : "text-amber-300"
                        }`}
                      >
                        {row.collection_delta >= 0 ? `+${row.collection_delta}` : row.collection_delta}
                      </td>
                      <td className="py-2 pr-4 font-mono text-slate-300">
                        {row.avg_dist_corrected ?? "—"} / {row.avg_dist_uncorrected ?? "—"}
                      </td>
                      <td className="py-2 pr-4 font-mono text-slate-300">
                        {row.spearman_corrected ?? "—"} / {row.spearman_uncorrected ?? "—"}
                      </td>
                      <td className="py-2 text-right font-mono text-slate-400">
                        {row.is_prefix_truncated ? "Yes" : "No"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Documented Cleaning & Engineering Ledger */}
          <div className="glass-panel rounded-2xl p-5">
            <div className="mb-4 flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              <div>
                <h2 className="text-base font-semibold text-white">
                  Documented Data Cleaning &amp; Methodological Audit (All 8 Rules)
                </h2>
                <p className="text-xs text-slate-400">
                  Live counts verified directly against the 1,939 raw files in data/raw/Deliver_data/.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {data.cleaning_decisions.map((d) => (
                <div
                  key={d.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 p-4"
                >
                  <div className="flex items-center gap-2">
                    <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
                      {d.id}
                    </span>
                    <h3 className="text-sm font-semibold text-white">{d.title}</h3>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">{d.summary}</p>
                  <p className="mt-2 rounded-lg bg-slate-900/80 px-2.5 py-1.5 font-mono text-[11px] text-cyan-300">
                    {d.impact}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
