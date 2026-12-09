"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Clock,
  Cpu,
  Database,
  Layers,
  LayoutDashboard,
  MapPin,
  Network,
  Recycle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { KpiCard } from "@/components/KpiCard";
import { api } from "@/lib/api";
import type { OverviewResponse } from "@/lib/types";

const DASHBOARD_MODULES = [
  {
    href: "/overview",
    title: "1. Overview",
    icon: LayoutDashboard,
    accent: "from-emerald-500/20 to-emerald-500/5 border-emerald-500/30 text-emerald-300",
    description:
      "Fleet-wide operational KPIs, WasteType & Capacity splits, Hotspot Tier breakdown, and Top-15 priority containers.",
  },
  {
    href: "/hotspot-map",
    title: "2. Hotspot Map",
    icon: MapPin,
    accent: "from-cyan-500/20 to-cyan-500/5 border-cyan-500/30 text-cyan-300",
    description:
      "Interactive MapLibre GL & Spatial Grid map with live DBSCAN ε/min_samples sliders, co-location handling, and container telemetry inspector.",
  },
  {
    href: "/temporal-analytics",
    title: "3. Temporal Analytics",
    icon: Clock,
    accent: "from-teal-500/20 to-emerald-500/5 border-teal-500/30 text-teal-300",
    description:
      "Monthly fill trends (2021–2023), 7×24 day-hour overflow heatmaps, fill distribution showing the 84–99% clamping gap, and collection cadences.",
  },
  {
    href: "/cluster-analysis",
    title: "4. Cluster Analysis",
    icon: Network,
    accent: "from-sky-500/20 to-cyan-500/5 border-sky-500/30 text-sky-300",
    description:
      "Haversine DBSCAN cluster profiles, clustered vs noise diagnostics, site multiplicity (244 stations → 484 containers), and waste mix.",
  },
  {
    href: "/model-analysis",
    title: "5. Model Analysis",
    icon: Cpu,
    accent: "from-violet-500/20 to-cyan-500/5 border-violet-500/30 text-violet-300",
    description:
      "K-distance elbow curves, ε × min_samples sensitivity surfaces, Site-Deduplicated vs Naive DBSCAN comparison, and Corrected vs UnCorrected audit.",
  },
];

export default function LandingPage() {
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    api
      .overview(800, 4)
      .then((res) => {
        if (mounted) setOverview(res);
      })
      .catch((err: unknown) => {
        if (mounted) setError(err instanceof Error ? err.message : "Backend unavailable");
      });
    return () => {
      mounted = false;
    };
  }, []);

  const kpis = overview?.kpis;

  return (
    <div className="min-h-screen bg-[#04080f] text-slate-100 bg-grid-pattern">
      {/* Ambient environmental lighting */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="animate-pulse-slow absolute -left-24 top-10 h-[28rem] w-[28rem] rounded-full bg-emerald-500/12 blur-[140px]" />
        <div className="animate-pulse-slow absolute -right-24 top-32 h-[30rem] w-[30rem] rounded-full bg-cyan-500/12 blur-[140px]" />
        <div className="animate-pulse-slow absolute bottom-0 left-1/3 h-80 w-80 rounded-full bg-teal-500/8 blur-[130px]" />
      </div>

      <Navbar />

      <main className="relative mx-auto max-w-[1440px] px-4 pb-20 pt-12 sm:px-6 lg:px-8">
        {/* Hero */}
        <section className="animate-page-enter relative overflow-hidden rounded-3xl border border-slate-800/80 bg-gradient-to-br from-[#091526]/95 via-[#060d18]/95 to-[#040911]/95 p-8 shadow-2xl sm:p-12 lg:p-16">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px overflow-hidden">
            <div className="animate-scan-beam h-full w-1/3 bg-gradient-to-r from-transparent via-emerald-400 to-transparent" />
          </div>

          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Environmental Telemetry • Haversine DBSCAN • FastAPI + Next.js</span>
              </div>

              <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
                Precision{" "}
                <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 bg-clip-text text-transparent">
                  SmartWaste AI
                </span>{" "}
                Intelligence
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Full-stack spatial clustering, collection-cycle analytics, and explainable overflow
                hotspot scoring computed live from{" "}
                <span className="font-mono font-semibold text-emerald-300">
                  {kpis ? kpis.total_raw_files.toLocaleString() : "—"}
                </span>{" "}
                raw telemetry files across{" "}
                <span className="font-mono font-semibold text-cyan-300">
                  {kpis ? kpis.total_containers : "—"}
                </span>{" "}
                recycling containers at{" "}
                <span className="font-mono font-semibold text-white">
                  {kpis ? kpis.unique_sites : "—"}
                </span>{" "}
                geographical stations.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link
                  href="/overview"
                  className="inline-flex items-center gap-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-950/60 transition hover:brightness-110"
                >
                  <span>Launch Overview Dashboard</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/hotspot-map"
                  className="inline-flex items-center gap-2 rounded-2xl border border-slate-700/80 bg-slate-900/80 px-5 py-3.5 text-sm font-semibold text-slate-200 transition hover:border-cyan-500/50 hover:text-cyan-300"
                >
                  <MapPin className="h-4 w-4 text-cyan-400" />
                  <span>Explore Hotspot Map</span>
                </Link>
              </div>
            </div>

            {/* Pipeline Telemetry Card */}
            <div className="lg:col-span-5">
              <div className="glass-panel rounded-2xl border-emerald-500/25 p-6">
                <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                      <Recycle className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-white">Live Pipeline Telemetry</h2>
                      <p className="text-xs text-slate-400">
                        {kpis
                          ? `${kpis.date_range.start} → ${kpis.date_range.end}`
                          : "Connecting to FastAPI backend..."}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                    <Activity className="h-3 w-3 animate-pulse" />
                    {kpis ? "Verified" : error ? "Offline" : "Syncing"}
                  </span>
                </div>

                {kpis ? (
                  <div className="mt-4 space-y-3 text-xs">
                    <div className="flex items-center justify-between rounded-xl bg-slate-950/60 px-3.5 py-2.5">
                      <span className="text-slate-400">Corrected Fill Readings</span>
                      <span className="font-mono font-bold text-emerald-300">
                        {kpis.corrected_readings.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-slate-950/60 px-3.5 py-2.5">
                      <span className="text-slate-400">Collection Events (Corr / Unc)</span>
                      <span className="font-mono font-bold text-cyan-300">
                        {kpis.corrected_collections.toLocaleString()} /{" "}
                        {kpis.uncorrected_collections.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-slate-950/60 px-3.5 py-2.5">
                      <span className="text-slate-400">Site-Deduplicated Clusters (ε=800m)</span>
                      <span className="font-mono font-bold text-white">
                        {kpis.active_clusters} clusters • Sil {kpis.silhouette_score ?? "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-slate-950/60 px-3.5 py-2.5">
                      <span className="text-slate-400">Cycle Quality (Avg_Dist / Spearman)</span>
                      <span className="font-mono font-bold text-amber-300">
                        {kpis.mean_avg_dist_corrected} / {kpis.mean_spearman_corrected}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 space-y-3">
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} className="h-9 animate-pulse rounded-xl bg-slate-900/70" />
                    ))}
                    {error && (
                      <p className="text-xs text-rose-300">
                        Backend API error: {error}. Start FastAPI on port 8000 to stream live metrics.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Live Animated KPI Strip */}
        {kpis && (
          <section className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              title="Monitored Containers"
              value={kpis.total_containers}
              subtitle={`${kpis.unique_sites} unique GPS stations (${kpis.co_located_sites} shared)`}
              icon={Database}
              accent="emerald"
              delayMs={0}
            />
            <KpiCard
              title="Corrected Fill Readings"
              value={kpis.corrected_readings}
              compact
              subtitle={`vs ${kpis.uncorrected_readings.toLocaleString()} UnCorrected rows`}
              icon={BarChart3}
              accent="cyan"
              delayMs={80}
            />
            <KpiCard
              title="Critical Hotspots"
              value={kpis.critical_hotspots}
              subtitle={`Top 15% priority tier • Mean score ${kpis.mean_hotspot_score}`}
              icon={ShieldCheck}
              accent="rose"
              delayMs={160}
            />
            <KpiCard
              title="Mean Fill & Clamping"
              value={kpis.mean_fill_pct}
              decimals={1}
              suffix="%"
              subtitle={`${kpis.pct_clamped_100}% clamped at 100% (84–99% absent)`}
              icon={Layers}
              accent="amber"
              delayMs={240}
            />
          </section>
        )}

        {/* Five Dashboard Modules */}
        <section className="mt-14">
          <div className="mb-6 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <h2 className="text-xl font-bold text-white sm:text-2xl">
                Analytical Modules
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Explore five real-time analytical workspaces powered directly by the Python ML backend.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-5">
            {DASHBOARD_MODULES.map((mod, idx) => {
              const Icon = mod.icon;
              return (
                <Link
                  key={mod.href}
                  href={mod.href}
                  style={{ animationDelay: `${idx * 70}ms` }}
                  className="glass-panel glass-panel-hover animate-card-enter group flex flex-col justify-between rounded-2xl p-5"
                >
                  <div>
                    <div
                      className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border bg-gradient-to-br ${mod.accent}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-base font-bold text-white transition group-hover:text-emerald-300">
                      {mod.title}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-slate-400">{mod.description}</p>
                  </div>
                  <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 transition group-hover:translate-x-1">
                    <span>Open Workspace</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Engineering & Data Integrity Highlights */}
        {overview && (
          <section className="mt-14">
            <div className="mb-5">
              <h2 className="text-xl font-bold text-white sm:text-2xl">
                Dataset Engineering &amp; Cleaning Guarantees
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Every chart and DBSCAN cluster accounts for verified anomalies discovered in raw data inspection.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {overview.cleaning_highlights.map((dec) => (
                <div key={dec.id} className="glass-panel rounded-2xl p-5">
                  <div className="flex items-center gap-2">
                    <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
                      {dec.id}
                    </span>
                    <h3 className="text-sm font-semibold text-white">{dec.title}</h3>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">{dec.summary}</p>
                  <p className="mt-2.5 rounded-lg bg-slate-950/60 px-3 py-2 font-mono text-[11px] text-cyan-300">
                    {dec.impact}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
