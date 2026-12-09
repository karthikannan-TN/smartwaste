"use client";

import React, { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";

interface KpiCardProps {
  title: string;
  value: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
  compact?: boolean;
  subtitle?: string;
  accent?: "emerald" | "cyan" | "amber" | "rose";
  icon: LucideIcon;
  delayMs?: number;
}

const ACCENT_MAP = {
  emerald: {
    border: "hover:border-emerald-500/40",
    glow: "from-emerald-500/20 to-cyan-500/5",
    iconBg: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    text: "text-emerald-400",
  },
  cyan: {
    border: "hover:border-cyan-500/40",
    glow: "from-cyan-500/20 to-emerald-500/5",
    iconBg: "bg-cyan-500/15 text-cyan-400 border-cyan-500/30",
    text: "text-cyan-400",
  },
  amber: {
    border: "hover:border-amber-500/40",
    glow: "from-amber-500/20 to-orange-500/5",
    iconBg: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    text: "text-amber-400",
  },
  rose: {
    border: "hover:border-rose-500/40",
    glow: "from-rose-500/20 to-pink-500/5",
    iconBg: "bg-rose-500/15 text-rose-400 border-rose-500/30",
    text: "text-rose-400",
  },
};

function formatAnimated(val: number, decimals: number, compact: boolean): string {
  if (compact) {
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
    if (val >= 10_000) return `${(val / 1_000).toFixed(1)}K`;
  }
  return val.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function KpiCard({
  title,
  value,
  decimals = 0,
  suffix = "",
  prefix = "",
  compact = false,
  subtitle,
  accent = "emerald",
  icon: Icon,
  delayMs = 0,
}: KpiCardProps) {
  const [displayValue, setDisplayValue] = useState(0);
  const styles = ACCENT_MAP[accent];

  useEffect(() => {
    let rafId = 0;
    const duration = 700;
    const start = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayValue(value * eased);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setDisplayValue(value);
      }
    };

    const timer = window.setTimeout(() => {
      rafId = requestAnimationFrame(step);
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [value, delayMs]);

  return (
    <div
      style={{ animationDelay: `${delayMs}ms` }}
      className={`glass-panel glass-panel-hover ${styles.border} animate-card-enter relative overflow-hidden rounded-2xl p-5`}
    >
      <div
        className={`pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-gradient-to-br ${styles.glow} blur-2xl`}
      />
      <div className="relative flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{title}</p>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="font-mono text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {prefix}
              {formatAnimated(displayValue, decimals, compact)}
              {suffix}
            </span>
          </div>
          {subtitle && <p className="mt-1.5 text-xs text-slate-400">{subtitle}</p>}
        </div>
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${styles.iconBg}`}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}
