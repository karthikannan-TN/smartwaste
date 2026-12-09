"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart2,
  Database,
  Flame,
  Layers,
  Recycle,
  Search,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { KpiCard } from "@/components/KpiCard";
import { PlotlyChart } from "@/components/PlotlyChart";
import { ApiErrorBanner, DashboardSkeleton } from "@/components/LoadingSkeleton";
import { ContainerDetailModal } from "@/components/ContainerDetailModal";
import { api } from "@/lib/api";
import { TIER_BADGE_CLASSES, TIER_COLORS } from "@/lib/colors";
import type { OverviewResponse } from "@/lib/types";

export default function OverviewPage() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedContainerId, setSelectedContainerId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [wasteFilter, setWasteFilter] = useState<string>("all");

  const loadData = () => {
    setLoading(true);
    setError(null);
    api
      .overview(800, 4)
      .then((res) => setData(res))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "Failed to load overview")
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const monthlyTraces = useMemo(() => {
    if (!data) return [];
    const m = data.monthly_trend;
    return [
      {
        type: "bar",
        x: m.map((d) => d.month),
        y: m.map((d) => d.collections_corrected),
        name: "Collections (Corrected)",
        yaxis: "y2",
        marker: { color: "rgba(6, 182, 212, 0.28)", line: { color: "rgba(6, 182, 212, 0.6)", width: 1 } },
      },
      {
        type: "scatter",
        mode: "lines+markers",
        x: m.map((d) => d.month),
        y: m.map((d) => d.mean_fill),
        name: "Mean Fill % (Corrected)",
        line: { color: "#10b981", width: 2.6 },
        marker: { size: 5, color: "#34d399" },
      },
      {
        type: "scatter",
        mode: "lines",
        x: m.map((d) => d.month),
        y: m.map((d) => d.pct_clamped_100),
        name: "Clamped 100% Share (%)",
        line: { color: "#f43f5e", width: 2, dash: "dash" },
      },
    ];
  }, [data]);

  const tierTraces = useMemo(() => {
    if (!data) return [];
    const td = data.tier_distribution;
    return [
      {
        type: "pie",
        hole: 0.62,
        labels: td.map((t) => t.tier),
        values: td.map((t) => t.count),
        marker: {
          colors: td.map((t) => TIER_COLORS[t.tier] ?? "#06b6d4"),
          line: { color: "#04080f", width: 2 },
        },
        textinfo: "label+percent",
        textfont: { color: "#f8fafc", size: 11 },
        hovertemplate: "<b>%{label}</b><br>%{value} containers (%{percent})<extra></extra>",
      },
    ];
  }, [data]);

  const wasteComparisonTraces = useMemo(() => {
    if (!data) return [];
    const wt = data.waste_type_summary;
    const metrics = [
      { key: "mean_fill", label: "Mean Fill (%)" },
      { key: "pct_clamped_100", label: "Clamped 100% (%)" },
      { key: "mean_hotspot_score", label: "Hotspot Score" },
      { key: "avg_fill_rate_per_day", label: "Fill Rate (%/day)" },
    ] as const;

    const palette = ["#10b981", "#06b6d4"];
    return wt.map((row, idx) => ({
      type: "bar",
      name: `${row.waste_type} (${row.container_count})`,
      x: metrics.map((m) => m.label),
      y: metrics.map((m) => row[m.key]),
      marker: { color: palette[idx % palette.length] },
    }));
  }, [data]);

  const filteredTopHotspots = useMemo(() => {
    if (!data) return [];
    return data.top_hotspots.filter((c) => {
      if (wasteFilter !== "all" && c.waste_type !== wasteFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          String(c.container_id).includes(q) ||
          c.site_id.toLowerCase().includes(q) ||
          c.waste_type.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data, search, wasteFilter]);

  return (
    <AppShell
      title="Operational Overview"
      badge="Dashboard 01 • Fleet Telemetry"
      subtitle="Executive summary of 484 waste containers across 244 geographical stations using the cleaned Corrected dataset (2021–2023)."
    >
      {loading && <DashboardSkeleton />}
      {!loading && error && <ApiErrorBanner message={error} onRetry={loadData} />}

      {!loading && !error && data && (
        <div className="space-y-6">
          {/* KPI Row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              title="Monitored Containers"
              value={data.kpis.total_containers}
              subtitle={`${data.kpis.unique_sites} GPS sites • ${data.kpis.co_located_sites} co-located`}
              icon={Database}
              accent="emerald"
              delayMs={0}
            />
            <KpiCard
              title="Corrected Readings"
              value={data.kpis.corrected_readings}
              compact
              subtitle={`${data.kpis.corrected_collections.toLocaleString()} collections (${data.kpis.median_collection_interval_days}d median)`}
              icon={Activity}
              accent="cyan"
              delayMs={70}
            />
            <KpiCard
              title="Mean Fill & Saturation"
              value={data.kpis.mean_fill_pct}
              decimals={1}
              suffix="%"
              subtitle={`${data.kpis.pct_clamped_100}% clamped at 100%`}
              icon={BarChart2}
              accent="amber"
              delayMs={140}
            />
            <KpiCard
              title="Critical Hotspots"
              value={data.kpis.critical_hotspots}
              subtitle={`Score >= ${data.hotspot_tier_thresholds.Critical} (p85) • ${data.kpis.high_hotspots} High`}
              icon={Flame}
              accent="rose"
              delayMs={210}
            />
          </div>

          {/* Monthly Trend + Tier Donut */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="glass-panel rounded-2xl p-5 lg:col-span-8">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Monthly Fleet Fill Level &amp; Collection Cadence
                  </h2>
                  <p className="text-xs text-slate-400">
                    Aggregated across {data.kpis.corrected_readings.toLocaleString()} clean Corrected readings and{" "}
                    {data.kpis.corrected_collections.toLocaleString()} collection events.
                  </p>
                </div>
                <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] text-emerald-300">
                  {data.kpis.date_range.start} → {data.kpis.date_range.end}
                </span>
              </div>
              <PlotlyChart
                data={monthlyTraces}
                height={340}
                layout={{
                  margin: { t: 24, r: 54, b: 48, l: 50 },
                  yaxis: { title: { text: "Fill / Clamped (%)" }, rangemode: "tozero" },
                  yaxis2: {
                    title: { text: "Monthly Collections", font: { color: "#06b6d4", size: 11 } },
                    overlaying: "y",
                    side: "right",
                    showgrid: false,
                    tickfont: { color: "#22d3ee", size: 11 },
                  },
                  legend: { orientation: "h", y: 1.13 },
                }}
              />
            </div>

            <div className="glass-panel rounded-2xl p-5 lg:col-span-4">
              <h2 className="text-base font-semibold text-white">Hotspot Tier Distribution</h2>
              <p className="text-xs text-slate-400">
                Empirical quantile tiers (Critical ≥ {data.hotspot_tier_thresholds.Critical}, High ≥{" "}
                {data.hotspot_tier_thresholds.High}, Moderate ≥ {data.hotspot_tier_thresholds.Moderate}).
              </p>
              <PlotlyChart
                data={tierTraces}
                height={250}
                layout={{ margin: { t: 16, r: 16, b: 16, l: 16 }, showlegend: false }}
              />
              <div className="mt-2 grid grid-cols-2 gap-2">
                {data.tier_distribution.map((t) => (
                  <div
                    key={t.tier}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-slate-200">{t.tier}</span>
                    <span className="font-mono text-slate-400">
                      {t.count} ({t.pct}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* WasteType Comparison + Capacity Breakdown */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="glass-panel rounded-2xl p-5 lg:col-span-7">
              <div className="mb-2 flex items-center gap-2">
                <Recycle className="h-4 w-4 text-emerald-400" />
                <h2 className="text-base font-semibold text-white">
                  Waste Stream Comparison (Paper &amp; Cardboard vs Mixed Packaging)
                </h2>
              </div>
              <p className="mb-3 text-xs text-slate-400">
                Comparing fill intensity, top-end clamping frequency, hotspot priority, and daily fill accumulation.
              </p>
              <PlotlyChart
                data={wasteComparisonTraces}
                height={300}
                layout={{
                  barmode: "group",
                  margin: { t: 24, r: 18, b: 48, l: 48 },
                  yaxis: { title: { text: "Metric Value" } },
                  legend: { orientation: "h", y: 1.14 },
                }}
              />
            </div>

            <div className="glass-panel rounded-2xl p-5 lg:col-span-5">
              <div className="mb-2 flex items-center gap-2">
                <Layers className="h-4 w-4 text-cyan-400" />
                <h2 className="text-base font-semibold text-white">
                  Container Capacity &amp; Quality Summary
                </h2>
              </div>
              <p className="mb-4 text-xs text-slate-400">
                Fleet breakdown across 2,500L, 3,000L, and 5,000L container units from INFO.csv.
              </p>
              <div className="space-y-3">
                {data.capacity_summary.map((cap) => (
                  <div
                    key={cap.capacity_liters}
                    className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-sm font-bold text-white">
                        {cap.capacity_liters.toLocaleString()} L Units
                      </span>
                      <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 font-mono text-xs text-cyan-300">
                        {cap.container_count} containers
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-xs text-slate-400">
                      <div>
                        Mean Fill: <span className="font-mono text-slate-200">{cap.mean_fill}%</span>
                      </div>
                      <div>
                        Fill Rate:{" "}
                        <span className="font-mono text-emerald-300">{cap.avg_fill_rate_per_day}%/d</span>
                      </div>
                      <div>
                        Hotspot:{" "}
                        <span className="font-mono text-amber-300">{cap.mean_hotspot_score}</span>
                      </div>
                    </div>
                  </div>
                ))}

                <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3.5 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-emerald-300">
                    <AlertTriangle className="h-4 w-4" />
                    <span>Corrected vs UnCorrected Quality Lift</span>
                  </div>
                  <p className="mt-1.5 text-slate-300">
                    Avg_Dist improved{" "}
                    <span className="font-mono text-white">
                      {data.kpis.mean_avg_dist_uncorrected} → {data.kpis.mean_avg_dist_corrected}
                    </span>{" "}
                    and Spearman monotonicity rose{" "}
                    <span className="font-mono text-white">
                      {data.kpis.mean_spearman_uncorrected} → {data.kpis.mean_spearman_corrected}
                    </span>
                    .
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Top 15 Hotspot Containers Table */}
          <div className="glass-panel rounded-2xl p-5">
            <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Top-15 Priority Hotspot Containers
                </h2>
                <p className="text-xs text-slate-400">
                  Click any row to inspect live Corrected vs UnCorrected telemetry and score contributions.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter ID, site, waste..."
                    className="rounded-xl border border-slate-800 bg-slate-950/70 py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder:text-slate-500 focus:border-emerald-500/50 focus:outline-none"
                  />
                </div>
                <select
                  value={wasteFilter}
                  onChange={(e) => setWasteFilter(e.target.value)}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs text-slate-200 focus:border-emerald-500/50 focus:outline-none"
                >
                  <option value="all">All Waste Types</option>
                  <option value="Paper & Cardboard">Paper &amp; Cardboard</option>
                  <option value="Mixed Packaging">Mixed Packaging</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2.5 pr-4">Rank</th>
                    <th className="py-2.5 pr-4">Container</th>
                    <th className="py-2.5 pr-4">Site</th>
                    <th className="py-2.5 pr-4">Waste Type</th>
                    <th className="py-2.5 pr-4">Capacity</th>
                    <th className="py-2.5 pr-4">Mean Fill</th>
                    <th className="py-2.5 pr-4">Clamped 100%</th>
                    <th className="py-2.5 pr-4">Rate (%/d)</th>
                    <th className="py-2.5 pr-4">Collections/Mo</th>
                    <th className="py-2.5 pr-4">Cluster</th>
                    <th className="py-2.5 text-right">Hotspot Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredTopHotspots.map((c) => (
                    <tr
                      key={c.container_id}
                      onClick={() => setSelectedContainerId(c.container_id)}
                      className="cursor-pointer transition hover:bg-emerald-500/8"
                    >
                      <td className="py-2.5 pr-4 font-mono text-slate-400">#{c.hotspot_rank}</td>
                      <td className="py-2.5 pr-4 font-mono font-bold text-emerald-300">
                        {c.container_id}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-slate-300">{c.site_id}</td>
                      <td className="py-2.5 pr-4 text-slate-200">{c.waste_type}</td>
                      <td className="py-2.5 pr-4 font-mono text-slate-300">{c.capacity_liters}L</td>
                      <td className="py-2.5 pr-4 font-mono text-slate-200">{c.mean_fill}%</td>
                      <td className="py-2.5 pr-4 font-mono text-rose-300">{c.pct_clamped_100}%</td>
                      <td className="py-2.5 pr-4 font-mono text-cyan-300">{c.avg_fill_rate_per_day}</td>
                      <td className="py-2.5 pr-4 font-mono text-slate-300">{c.collections_per_month}</td>
                      <td className="py-2.5 pr-4 font-mono text-slate-400">
                        {c.cluster_id === -1 ? "Noise" : `C${c.cluster_id + 1}`}
                      </td>
                      <td className="py-2.5 text-right">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono font-semibold ${
                            TIER_BADGE_CLASSES[c.hotspot_tier] ?? ""
                          }`}
                        >
                          {c.hotspot_score}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <ContainerDetailModal
        containerId={selectedContainerId}
        onClose={() => setSelectedContainerId(null)}
        onSwitchContainer={(id) => setSelectedContainerId(id)}
      />
    </AppShell>
  );
}
