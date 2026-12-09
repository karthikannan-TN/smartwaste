"use client";

import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

export function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="glass-panel h-28 rounded-2xl bg-slate-900/60" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="glass-panel h-96 rounded-2xl bg-slate-900/60" />
        <div className="glass-panel h-96 rounded-2xl bg-slate-900/60" />
      </div>
    </div>
  );
}

export function ApiErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="glass-panel flex flex-col items-start justify-between gap-4 rounded-2xl border-rose-500/35 bg-rose-950/20 p-6 sm:flex-row sm:items-center">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 rounded-xl bg-rose-500/20 p-2 text-rose-400">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-rose-200">Unable to reach SmartWaste AI Backend</h3>
          <p className="mt-1 text-xs text-rose-300/80">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="inline-flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-2 text-xs font-medium text-rose-200 transition hover:bg-rose-500/25"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry Request
        </button>
      )}
    </div>
  );
}
