"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  Clock,
  Cpu,
  LayoutDashboard,
  MapPin,
  Menu,
  Network,
  Recycle,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import type { HealthResponse } from "@/lib/types";

export const DASHBOARD_NAV_ITEMS = [
  { href: "/overview", label: "Overview", icon: LayoutDashboard },
  { href: "/hotspot-map", label: "Hotspot Map", icon: MapPin },
  { href: "/temporal-analytics", label: "Temporal Analytics", icon: Clock },
  { href: "/cluster-analysis", label: "Cluster Analysis", icon: Network },
  { href: "/model-analysis", label: "Model Analysis", icon: Cpu },
] as const;

export function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);

  useEffect(() => {
    let mounted = true;
    api
      .health()
      .then((res) => {
        if (!mounted) return;
        setHealth(res);
        setApiOnline(true);
      })
      .catch(() => {
        if (mounted) setApiOnline(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#04080f]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <Link href="/" className="group flex items-center gap-3">
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/40 bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 shadow-lg shadow-emerald-950/50 transition group-hover:scale-105">
            <Recycle className="h-5 w-5 text-emerald-400" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-base font-bold tracking-tight text-white">SmartWaste</span>
              <span className="rounded-md bg-gradient-to-r from-emerald-400 to-cyan-400 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-950">
                AI
              </span>
            </div>
            <p className="hidden text-[11px] text-slate-400 sm:block">
              Environmental &amp; Spatial Intelligence
            </p>
          </div>
        </Link>

        {/* Five Dashboard Links */}
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Dashboard Navigation">
          {DASHBOARD_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-all duration-200 ${
                  active
                    ? "border border-emerald-500/35 bg-emerald-500/12 text-emerald-300 shadow-sm shadow-emerald-950/50"
                    : "border border-transparent text-slate-400 hover:border-slate-800 hover:bg-slate-900/60 hover:text-slate-100"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? "text-emerald-400" : "text-slate-500"}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Live Backend Status + Mobile Trigger */}
        <div className="flex items-center gap-3">
          <div
            className={`hidden items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-medium sm:flex ${
              apiOnline === true
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : apiOnline === false
                  ? "border-rose-500/30 bg-rose-500/10 text-rose-300"
                  : "border-slate-700 bg-slate-900/70 text-slate-400"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                apiOnline === true
                  ? "animate-pulse bg-emerald-400"
                  : apiOnline === false
                    ? "bg-rose-400"
                    : "bg-slate-500"
              }`}
            />
            {apiOnline === true && health ? (
              <span className="font-mono">
                {health.containers_loaded} Bins • {health.unique_sites} Sites
              </span>
            ) : apiOnline === false ? (
              <span>API Offline</span>
            ) : (
              <span className="flex items-center gap-1">
                <Activity className="h-3 w-3 animate-spin" /> Connecting...
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/80 text-slate-300 transition hover:border-emerald-500/40 hover:text-white lg:hidden"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-slate-800/80 bg-[#060c16] px-4 py-3 lg:hidden">
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {DASHBOARD_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                    active
                      ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      : "text-slate-300 hover:bg-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4 text-emerald-400" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2.5 text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <BarChart3 className="h-3.5 w-3.5 text-cyan-400" />
              FastAPI + Haversine DBSCAN
            </span>
            <span className="font-mono text-emerald-400">
              {apiOnline && health ? `${health.containers_loaded} Containers` : "Checking API"}
            </span>
          </div>
        </div>
      )}
    </header>
  );
}
