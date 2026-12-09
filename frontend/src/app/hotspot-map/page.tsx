"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Filter, Layers, MapPin, Network, SlidersHorizontal } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { KpiCard } from "@/components/KpiCard";
import { HotspotGeoMap } from "@/components/HotspotGeoMap";
import { ApiErrorBanner, DashboardSkeleton } from "@/components/LoadingSkeleton";
import { ContainerDetailModal } from "@/components/ContainerDetailModal";
import { api } from "@/lib/api";
import { TIER_BADGE_CLASSES } from "@/lib/colors";
import type { ContainerRecord, HotspotMapResponse } from "@/lib/types";

export default function HotspotMapPage() {
  const [epsMeters, setEpsMeters] = useState(800);
  const [minSamples, setMinSamples] = useState(4);
  const [mode, setMode] = useState<"site_deduplicated" | "naive_container">("site_deduplicated");
  const [entityMode, setEntityMode] = useState<"sites" | "containers">("containers");
  const [colorBy, setColorBy] = useState<"hotspot" | "cluster" | "waste_type">("hotspot");
  const [wasteType, setWasteType] = useState<string>("all");
  const [hotspotTier, setHotspotTier] = useState<string>("all");
  const [clusterId, setClusterId] = useState<string>("all");
  const [showHulls, setShowHulls] = useState(true);

  const [data, setData] = useState<HotspotMapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedContainerId, setSelectedContainerId] = useState<number | null>(null);

  const loadMap = useCallback(() => {
    setError(null);
    api
      .hotspotMap({
        epsMeters,
        minSamples,
        mode,
        wasteType,
        hotspotTier,
        clusterId: clusterId === "all" ? null : Number(clusterId),
      })
      .then((res) => setData(res))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "Failed to load hotspot map")
      )
      .finally(() => setLoading(false));
  }, [epsMeters, minSamples, mode, wasteType, hotspotTier, clusterId]);

  useEffect(() => {
    const timer = window.setTimeout(loadMap, 120);
    return () => window.clearTimeout(timer);
  }, [loadMap]);

  const flatContainers = useMemo<ContainerRecord[]>(() => {
    if (!data) return [];
    return data.sites
      .flatMap((s) => s.containers)
      .sort((a, b) => b.hotspot_score - a.hotspot_score);
  }, [data]);

  return (
    <AppShell
      title="Interactive Geographical Hotspot Map"
      badge="Dashboard 02 • Haversine Spatial Intelligence"
      subtitle="Explore the 484 waste containers across 244 physical stations with live Haversine DBSCAN clustering, convex hulls, and co-located station inspection."
    >
      {loading && !data && <DashboardSkeleton />}
      {error && <ApiErrorBanner message={error} onRetry={loadMap} />}

      {data && (
        <div className="space-y-6">
          {/* Dynamic KPI bar */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              title="Visible Sites / Bins"
              value={data.sites.length}
              subtitle={`${flatContainers.length} containers matching active filters`}
              icon={MapPin}
              accent="emerald"
            />
            <KpiCard
              title="DBSCAN Clusters"
              value={data.metrics.n_clusters}
              subtitle={`ε = ${epsMeters} m • min_samples = ${minSamples}`}
              icon={Network}
              accent="cyan"
            />
            <KpiCard
              title="Silhouette Score"
              value={data.metrics.silhouette_score ?? 0}
              decimals={3}
              subtitle={`Haversine non-noise sites (${data.metrics.clustered_count})`}
              icon={Layers}
              accent="amber"
            />
            <KpiCard
              title="Clustered vs Noise Score"
              value={data.metrics.clustered_mean_hotspot_score}
              decimals={1}
              subtitle={`Noise mean score: ${data.metrics.noise_mean_hotspot_score} (${data.metrics.noise_sites} sites)`}
              icon={SlidersHorizontal}
              accent="rose"
            />
          </div>

          {/* Controls Panel */}
          <div className="glass-panel rounded-2xl p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                <Filter className="h-3.5 w-3.5" />
                <span>Live DBSCAN &amp; Layer Controls</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-300">
                  <input
                    type="checkbox"
                    checked={showHulls}
                    onChange={(e) => setShowHulls(e.target.checked)}
                    className="accent-emerald-400"
                  />
                  Show Cluster Hulls
                </label>
                <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950/70 p-0.5">
                  <button
                    type="button"
                    onClick={() => setEntityMode("containers")}
                    className={`rounded-lg px-2.5 py-1 font-medium transition ${
                      entityMode === "containers"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    484 Containers
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntityMode("sites")}
                    className={`rounded-lg px-2.5 py-1 font-medium transition ${
                      entityMode === "sites"
                        ? "bg-cyan-500/20 text-cyan-300"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    244 Sites
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-6">
              <div>
                <div className="flex justify-between text-xs text-slate-300">
                  <span>Radius ε (meters)</span>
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
                <label className="block text-xs text-slate-400">Clustering Mode</label>
                <select
                  value={mode}
                  onChange={(e) =>
                    setMode(e.target.value as "site_deduplicated" | "naive_container")
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs text-slate-200 focus:border-emerald-500/50 focus:outline-none"
                >
                  <option value="site_deduplicated">Site-Deduplicated (244 sites)</option>
                  <option value="naive_container">Naive Container-Level (484 rows)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400">Color Encoding</label>
                <select
                  value={colorBy}
                  onChange={(e) =>
                    setColorBy(e.target.value as "hotspot" | "cluster" | "waste_type")
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs text-slate-200 focus:border-emerald-500/50 focus:outline-none"
                >
                  <option value="hotspot">Hotspot Priority Tier</option>
                  <option value="cluster">DBSCAN Cluster ID</option>
                  <option value="waste_type">Waste Type</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400">Waste Type</label>
                <select
                  value={wasteType}
                  onChange={(e) => setWasteType(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs text-slate-200 focus:border-emerald-500/50 focus:outline-none"
                >
                  <option value="all">All Waste Types</option>
                  <option value="Paper & Cardboard">Paper &amp; Cardboard</option>
                  <option value="Mixed Packaging">Mixed Packaging</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-slate-400">Hotspot Tier</label>
                  <select
                    value={hotspotTier}
                    onChange={(e) => setHotspotTier(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-950/80 px-2.5 py-2 text-xs text-slate-200 focus:border-emerald-500/50 focus:outline-none"
                  >
                    <option value="all">All</option>
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Moderate">Moderate</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400">Cluster</label>
                  <select
                    value={clusterId}
                    onChange={(e) => setClusterId(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-950/80 px-2.5 py-2 text-xs text-slate-200 focus:border-emerald-500/50 focus:outline-none"
                  >
                    <option value="all">All</option>
                    <option value="-1">Noise</option>
                    {data.clusters.map((cl) => (
                      <option key={cl.cluster_id} value={String(cl.cluster_id)}>
                        {cl.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Map + Ranked Hotspot List */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="glass-panel rounded-2xl p-4 xl:col-span-8">
              <HotspotGeoMap
                sites={data.sites}
                clusters={data.clusters}
                colorBy={colorBy}
                entityMode={entityMode}
                showHulls={showHulls}
                height={580}
                onSelectContainer={(id) => setSelectedContainerId(id)}
              />
            </div>

            <div className="glass-panel flex max-h-[660px] flex-col rounded-2xl p-5 xl:col-span-4">
              <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">Filtered Container Queue</h2>
                  <p className="text-xs text-slate-400">
                    Sorted by Hotspot Score ({flatContainers.length} matching)
                  </p>
                </div>
              </div>

              <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
                {flatContainers.slice(0, 60).map((c) => (
                  <button
                    key={c.container_id}
                    type="button"
                    onClick={() => setSelectedContainerId(c.container_id)}
                    className="w-full rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 text-left transition hover:border-emerald-500/45 hover:bg-slate-900/80"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-emerald-300">
                          #{c.container_id}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">{c.site_id}</span>
                      </div>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                          TIER_BADGE_CLASSES[c.hotspot_tier] ?? ""
                        }`}
                      >
                        {c.hotspot_score} • {c.hotspot_tier}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                      <span>
                        {c.waste_type} • {c.capacity_liters}L
                      </span>
                      <span className="font-mono text-slate-300">
                        Mean {c.mean_fill}% | 100%: {c.pct_clamped_100}%
                      </span>
                    </div>
                  </button>
                ))}
              </div>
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
