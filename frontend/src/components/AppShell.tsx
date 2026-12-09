"use client";

import React from "react";
import { Navbar } from "./Navbar";

interface AppShellProps {
  title: string;
  subtitle: string;
  badge?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({ title, subtitle, badge, actions, children }: AppShellProps) {
  return (
    <div className="min-h-screen bg-[#04080f] text-slate-100 bg-grid-pattern">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-32 top-16 h-96 w-96 rounded-full bg-emerald-500/8 blur-[120px]" />
        <div className="absolute -right-32 top-48 h-96 w-96 rounded-full bg-cyan-500/8 blur-[120px]" />
      </div>

      <Navbar />

      <main className="animate-page-enter relative mx-auto max-w-[1440px] px-4 py-7 sm:px-6 lg:px-8">
        <div className="mb-7 flex flex-col justify-between gap-4 border-b border-slate-800/80 pb-6 md:flex-row md:items-end">
          <div>
            {badge && (
              <span className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                {badge}
              </span>
            )}
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">{title}</h1>
            <p className="mt-1.5 max-w-3xl text-sm text-slate-400">{subtitle}</p>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
        </div>

        {children}
      </main>
    </div>
  );
}
