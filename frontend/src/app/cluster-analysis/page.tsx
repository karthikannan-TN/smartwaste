"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Layers, MapPin, Network, SlidersHorizontal } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { KpiCard } from "@/components/KpiCard";
import { PlotlyChart } from "@/components/PlotlyChart";
import { ApiErrorBanner, DashboardSkeleton } from "@/components/LoadingSkeleton";
import { ContainerDetailModal } from "@/components/ContainerDetailModal";
import { api } from "@/lib/api";
import { getClusterColor, TIER_BADGE_CLASSES } from "@/lib/colors";
import type { ClustersResponse } from "@/lib/types";

export default function ClusterAnalysisPage() {
  const [epsMeters, setEpsMeters] = useState(800);
  const [minSamples, setMinSamples] = useState(4);
  const [mode, setMode] = useState<"site_deduplicated" | "naive_container">("site_deduplicated");
  const [selectedClusterFilter, setSelectedClusterFilter] = useState<string>("all");

  const [data, setData] = useState<ClustersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedContainerId, setSelectedContainerId] = useState<number | null>(null);

  const loadClusters = useCallback(() => {
    setError(null);
    api
      .clusters(epsMeters, minSamples, mode)
      .then((res) => setData(res))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "Failed to load cluster analysis")
      )
      .finally(() => setLoading(false));
  }, [epsMeters, minSamples, mode]);

  useEffect(() => {
    const timer = window.setTimeout(loadClusters, 120);
    return () => window.clearTimeout(timer);
  }, [loadClusters]);

  const bubbleTraces = useMemo(() => {
    if (!data || data.clusters.length === 0) return [];
    const cls = data.clusters;
    return [
      {
        type: "scatter",
        mode: "markers+text",
        x: cls.map((c) => c.mean_fill),
        y: cls.map((c) => c.mean_hotspot_score),
        text: cls.map((c) => `C${c.cluster_id + 1}`),
        textposition: "top center",
        textfont: { color: "#e2e8f0", size: 11 },
        marker: {
          size: cls.map((c) => 12 + c.container_count * 0.65),
          color: cls.map((c) => getClusterColor(c.cluster_id)),
          opacity: 0.88,
          line: { color: "#04080f", width: 1.5 },
        },
        customdata: cls.map((c) => [c.site_count, c.container_count, c.radius_m, c.pct_clamped_100]),
        hovertemplate:
          "<b>%{text}</b><br>" +
          "Mean Fill: %{x:.2f}% | Mean Hotspot: %{y:.2f}<br>" +
          "Sites: %{customdata[0]} | Containers: %{customdata[1]}<br>" +
          "Radius: %{customdata[2]}m | Clamped 100%: %{customdata[3]}%<extra></extra>",
      },
    ];
  }, [data]);

  const compositionTraces = useMemo(() => {
    if (!data || data.clusters.length === 0) return [];
    const cls = data.clusters;
    return [
      {
        type: "bar",
        name: "Paper & Cardboard",
        x: cls.map((c) => c.label),
        y: cls.map((c) => c.paper_count),
        marker: { color: "#10b981" },
      },
      {
        type: "bar",
        name: "Mixed Packaging",
        x: cls.map((c) => c.label),
        y: cls.map((c) => c.mixed_count),
        marker: { color: "#06b6d4" },
      },
    ];
  }, [data]);

  const filteredContainers = useMemo(() => {
    if (!data) return [];
    if (selectedClusterFilter === "all") return data.containers.slice(0, 80);
    const cidNum = Number(selectedClusterFilter);
    return data.containers.filter((c) => c.cluster_id === cidNum);
  }, [data, selectedClusterFilter]);

  return (
    <AppShell
      title="DBSCAN Cluster Analysis"
      badge="Dashboard 04 • Spatial Grouping"
      subtitle="Evaluate Haversine DBSCAN spatial clusters, co-located station multiplicity (244 stations → 484 containers), and clustered vs noise telemetry behavior."
    >
      {loading && !data && <DashboardSkeleton />}
      {error && <ApiErrorBanner message={error} onRetry={loadClusters} />}

      {data && (
        <div className="space-y-6">
          {/* KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              title="Discovered Clusters"
              value={data.metrics.n_clusters}
              subtitle={`ε = ${epsMeters}m • min_samples = ${minSamples} (${mode === "site_deduplicated" ? "244 sites" : "484 rows"})`}
              icon={Network}
              accent="emerald"
            />
            <KpiCard
              title="Silhouette Score"
              value={data.metrics.silhouette_score ?? 0}
              decimals={3}
              subtitle={`DBI: ${data.metrics.davies_bouldin_score ?? "—"} • CH: ${data.metrics.calinski_harabasz_score ?? "—"}`}
              icon={SlidersHorizontal}
              accent="cyan"
            />
            <KpiCard
              title="Clustered Containers"
              value={data.metrics.container_count_total - data.metrics.noise_containers}
              subtitle={`${data.metrics.clustered_count} clustered sites • Mean Hotspot ${data.comparison.clustered.mean_hotspot_score}`}
              icon={Layers}
              accent="amber"
            />
            <KpiCard
              title="Noise / Isolated Sites"
              value={data.metrics.noise_sites}
              subtitle={`${data.metrics.noise_containers} containers (${data.metrics.noise_containers_pct}%) • Mean Hotspot ${data.comparison.noise.mean_hotspot_score}`}
              icon={MapPin}
              accent="rose"
            />
          </div>

          {/* Controls + Co-location Card */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="glass-panel rounded-2xl p-5 lg:col-span-7">
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-emerald-300">
                DBSCAN Clustering Configuration
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <div className="flex justify-between text-xs text-slate-300">
                    <span>Haversine ε</span>
                    <span className="font-mono font-bold text-emerald-300">{epsMeters} m</span>
                  </div>
                  <input
                    type="range"
                    min={250}
                    max={2000}
                    step={50}
                    value={epsMeters}
                    onChange={(e) => setEpsMeters(Number(e.target.value))}
                    className="sw-slider mt-2 w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs text-slate-300">
                    <span>min_samples</span>
                    <span className="font-mono font-bold text-cyan-300">{minSamples}</span>
                  </div>
                  <input
                    type="range"
                    min={3}
                    max={6}
                    step={1}
                    value={minSamples}
                    onChange={(e) => setMinSamples(Number(e.target.value))}
                    className="sw-slider mt-2 w-full"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400">Co-Location Strategy</label>
                  <select
                    value={mode}
                    onChange={(e) =>
                      setMode(e.target.value as "site_deduplicated" | "naive_container")
                    }
                    className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs text-slate-200 focus:border-emerald-500/50 focus:outline-none"
                  >
                    <option value="site_deduplicated">Site-Deduplicated (Recommended)</option>
                    <option value="naive_container">Naive Container-Level (484 rows)</option>
                  </select>
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-400">
                In Site-Deduplicated mode, DBSCAN clusters the 244 unique GPS coordinates first so co-located stations do not artificially satisfy <code className="text-emerald-300">min_samples</code>, then maps cluster IDs cleanly back to all 484 containers.
              </p>
            </div>

            <div className="glass-panel rounded-2xl p-5 lg:col-span-5">
              <h2 className="text-sm font-semibold text-white">
                Station Multiplicity &amp; Noise vs Clustered Split
              </h2>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
                  <div className="font-mono text-lg font-bold text-emerald-300">
                    {data.site_multiplicity["2"] ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-400">Paired Sites (2 bins)</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
                  <div className="font-mono text-lg font-bold text-cyan-300">
                    {data.site_multiplicity["1"] ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-400">Solo Sites (1 bin)</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
                  <div className="font-mono text-lg font-bold text-amber-300">
                    {data.site_multiplicity["3"] ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-400">Triple Site (3 bins)</div>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/20 p-2.5">
                  <span className="text-emerald-300 font-semibold">Clustered:</span>{" "}
                  <span className="font-mono text-slate-200">
                    {data.comparison.clustered.mean_fill}% fill • {data.comparison.clustered.collections_per_month}/mo
                  </span>
                </div>
                <div className="rounded-xl border border-slate-700 bg-slate-950/60 p-2.5">
                  <span className="text-slate-300 font-semibold">Noise:</span>{" "}
                  <span className="font-mono text-slate-200">
                    {data.comparison.noise.mean_fill}% fill • {data.comparison.noise.collections_per_month}/mo
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Cluster Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="glass-panel rounded-2xl p-5 lg:col-span-6">
              <h2 className="text-base font-semibold text-white">
                Cluster Risk Matrix (Mean Fill vs Hotspot Score)
              </h2>
              <p className="mb-3 text-xs text-slate-400">
                Bubble area proportional to container count per cluster.
              </p>
              <PlotlyChart
                data={bubbleTraces}
                height={330}
                layout={{
                  margin: { t: 24, r: 18, b: 48, l: 50 },
                  xaxis: { title: { text: "Cluster Mean Fill (%)" } },
                  yaxis: { title: { text: "Cluster Mean Hotspot Score" } },
                }}
              />
            </div>

            <div className="glass-panel rounded-2xl p-5 lg:col-span-6">
              <h2 className="text-base font-semibold text-white">
                Waste Stream Balance per Spatial Cluster
              </h2>
              <p className="mb-3 text-xs text-slate-400">
                Container counts by waste type across discovered Haversine clusters.
              </p>
              <PlotlyChart
                data={compositionTraces}
                height={330}
                layout={{
                  barmode: "stack",
                  margin: { t: 24, r: 18, b: 60, l: 48 },
                  yaxis: { title: { text: "Containers" } },
                  legend: { orientation: "h", y: 1.14 },
                }}
              />
            </div>
          </div>

          {/* Cluster Cards Grid */}
          <div>
            <h2 className="mb-3 text-base font-semibold text-white">
              Spatial Cluster Profiles ({data.clusters.length} Clusters)
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {data.clusters.map((cl) => (
                <button
                  key={cl.cluster_id}
                  type="button"
                  onClick={() =>
                    setSelectedClusterFilter((prev) =>
                      prev === String(cl.cluster_id) ? "all" : String(cl.cluster_id)
                    )
                  }
                  className={`glass-panel glass-panel-hover rounded-2xl p-4 text-left ${
                    selectedClusterFilter === String(cl.cluster_id)
                      ? "border-emerald-400/70 ring-1 ring-emerald-400/40"
                      : ""
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: getClusterColor(cl.cluster_id) }}
                      />
                      <span className="text-sm font-bold text-white">{cl.label}</span>
                    </div>
                    <span className="font-mono text-xs font-bold text-amber-300">
                      Score {cl.mean_hotspot_score}
                    </span>
                  </div>
                  <div className="mt-2.5 grid grid-cols-2 gap-y-1.5 text-xs text-slate-400">
                    <div>
                      Sites: <span className="font-mono text-slate-200">{cl.site_count}</span>
                    </div>
                    <div>
                      Bins: <span className="font-mono text-slate-200">{cl.container_count}</span>
                    </div>
                    <div>
                      Mean Fill: <span className="font-mono text-emerald-300">{cl.mean_fill}%</span>
                    </div>
                    <div>
                      Radius: <span className="font-mono text-cyan-300">{cl.radius_m} m</span>
                    </div>
                    <div>
                      Critical: <span className="font-mono text-rose-300">{cl.critical_count}</span>
                    </div>
                    <div>
                      Cap: <span className="font-mono text-slate-200">{(cl.total_capacity_liters / 1000).toFixed(1)}kL</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Cluster Members Table */}
          <div className="glass-panel rounded-2xl p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Container Cluster Assignments
                </h2>
                <p className="text-xs text-slate-400">
                  Filter by cluster or inspect individual containers (click any row to open telemetry).
                </p>
              </div>
              <select
                value={selectedClusterFilter}
                onChange={(e) => setSelectedClusterFilter(e.target.value)}
                className="rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-1.5 text-xs text-slate-200 focus:border-emerald-500/50 focus:outline-none"
              >
                <option value="all">Top 80 Containers (All)</option>
                <option value="-1">Noise / Isolated Only</option>
                {data.clusters.map((cl) => (
                  <option key={cl.cluster_id} value={String(cl.cluster_id)}>
                    {cl.label} ({cl.container_count} bins)
                  </option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-4">Cluster</th>
                    <th className="py-2 pr-4">Container</th>
                    <th className="py-2 pr-4">Site</th>
                    <th className="py-2 pr-4">Waste Type</th>
                    <th className="py-2 pr-4">Capacity</th>
                    <th className="py-2 pr-4">Mean Fill</th>
                    <th className="py-2 pr-4">Fill Rate</th>
                    <th className="py-2 text-right">Hotspot Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredContainers.map((c) => (
                    <tr
                      key={c.container_id}
                      onClick={() => setSelectedContainerId(c.container_id)}
                      className="cursor-pointer transition hover:bg-emerald-500/8"
                    >
                      <td className="py-2 pr-4 font-mono">
                        {c.cluster_id === -1 ? (
                          <span className="text-slate-500">Noise</span>
                        ) : (
                          <span style={{ color: getClusterColor(c.cluster_id) }}>
                            Cluster {c.cluster_id + 1}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-4 font-mono font-bold text-emerald-300">
                        {c.container_id}
                      </td>
                      <td className="py-2 pr-4 font-mono text-slate-300">{c.site_id}</td>
                      <td className="py-2 pr-4 text-slate-200">{c.waste_type}</td>
                      <td className="py-2 pr-4 font-mono text-slate-300">{c.capacity_liters}L</td>
                      <td className="py-2 pr-4 font-mono text-slate-200">{c.mean_fill}%</td>
                      <td className="py-2 pr-4 font-mono text-cyan-300">
                        {c.avg_fill_rate_per_day}%/d
                      </td>
                      <td className="py-2 text-right">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${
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
        epsMeters={epsMeters}
        minSamples={minSamples}
        onClose={() => setSelectedContainerId(null)}
        onSwitchContainer={(id) => setSelectedContainerId(id)}
      />
    </AppShell>
  );
}
