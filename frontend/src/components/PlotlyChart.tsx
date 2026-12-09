"use client";

import React, { useEffect, useRef, useState } from "react";

export interface PlotlyPointClick {
  pointIndex: number;
  curveNumber: number;
  customdata?: unknown;
  x?: unknown;
  y?: unknown;
  lat?: number;
  lon?: number;
}

interface PlotlyInstance {
  react: (
    el: HTMLElement,
    data: Record<string, unknown>[],
    layout: Record<string, unknown>,
    config?: Record<string, unknown>
  ) => Promise<void>;
  Plots: {
    resize: (el: HTMLElement) => void;
    purge: (el: HTMLElement) => void;
  };
}

declare global {
  interface Window {
    Plotly?: PlotlyInstance;
  }
}

let plotlyLoadPromise: Promise<PlotlyInstance> | null = null;

export function ensurePlotlyLoaded(): Promise<PlotlyInstance> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Plotly requires a browser environment"));
  }
  if (window.Plotly) {
    return Promise.resolve(window.Plotly);
  }
  if (plotlyLoadPromise) {
    return plotlyLoadPromise;
  }

  plotlyLoadPromise = new Promise<PlotlyInstance>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-plotly-vendor="true"]');
    if (existing) {
      existing.addEventListener("load", () => {
        if (window.Plotly) resolve(window.Plotly);
        else reject(new Error("Plotly global missing after script load"));
      });
      existing.addEventListener("error", () => reject(new Error("Failed to load local Plotly.js")));
      return;
    }

    const script = document.createElement("script");
    script.src = "/vendor/plotly.min.js";
    script.async = true;
    script.dataset.plotlyVendor = "true";
    script.onload = () => {
      if (window.Plotly) resolve(window.Plotly);
      else reject(new Error("Plotly failed to attach to window"));
    };
    script.onerror = () => reject(new Error("Failed to load /vendor/plotly.min.js"));
    document.head.appendChild(script);
  });

  return plotlyLoadPromise;
}

interface PlotlyChartProps {
  data: Record<string, unknown>[];
  layout?: Record<string, unknown>;
  config?: Record<string, unknown>;
  height?: number;
  className?: string;
  onPointClick?: (pt: PlotlyPointClick) => void;
}

export function PlotlyChart({
  data,
  layout = {},
  config = {},
  height = 360,
  className = "",
  onPointClick,
}: PlotlyChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const clickRef = useRef(onPointClick);
  const [ready, setReady] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  useEffect(() => {
    clickRef.current = onPointClick;
  }, [onPointClick]);

  useEffect(() => {
    let active = true;
    const el = containerRef.current;
    if (!el) return;

    const mergedLayout: Record<string, unknown> = {
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(6, 12, 22, 0.52)",
      font: {
        color: "#cbd5e1",
        family: "Inter, Segoe UI, system-ui, sans-serif",
        size: 12,
      },
      margin: { t: 28, r: 20, b: 48, l: 56 },
      hoverlabel: {
        bgcolor: "#09111e",
        bordercolor: "#10b981",
        font: { color: "#f8fafc", size: 12 },
      },
      xaxis: {
        gridcolor: "rgba(148, 163, 184, 0.1)",
        zerolinecolor: "rgba(148, 163, 184, 0.16)",
        tickfont: { color: "#94a3b8", size: 11 },
        ...((layout.xaxis as Record<string, unknown>) ?? {}),
      },
      yaxis: {
        gridcolor: "rgba(148, 163, 184, 0.1)",
        zerolinecolor: "rgba(148, 163, 184, 0.16)",
        tickfont: { color: "#94a3b8", size: 11 },
        ...((layout.yaxis as Record<string, unknown>) ?? {}),
      },
      legend: {
        bgcolor: "rgba(9, 17, 30, 0.65)",
        bordercolor: "rgba(148, 163, 184, 0.15)",
        borderwidth: 1,
        font: { color: "#e2e8f0", size: 11 },
        ...((layout.legend as Record<string, unknown>) ?? {}),
      },
      ...layout,
    };

    // Preserve merged xaxis/yaxis if layout overwrote them
    if (layout.xaxis) {
      mergedLayout.xaxis = {
        gridcolor: "rgba(148, 163, 184, 0.1)",
        zerolinecolor: "rgba(148, 163, 184, 0.16)",
        tickfont: { color: "#94a3b8", size: 11 },
        ...(layout.xaxis as Record<string, unknown>),
      };
    }
    if (layout.yaxis) {
      mergedLayout.yaxis = {
        gridcolor: "rgba(148, 163, 184, 0.1)",
        zerolinecolor: "rgba(148, 163, 184, 0.16)",
        tickfont: { color: "#94a3b8", size: 11 },
        ...(layout.yaxis as Record<string, unknown>),
      };
    }

    const mergedConfig: Record<string, unknown> = {
      responsive: true,
      displaylogo: false,
      modeBarButtonsToRemove: ["lasso2d", "select2d", "autoScale2d"],
      ...config,
    };

    ensurePlotlyLoaded()
      .then((Plotly) => {
        if (!active || !containerRef.current) return;
        return Plotly.react(containerRef.current, data, mergedLayout, mergedConfig).then(() => {
          if (!active || !containerRef.current) return;
          setReady(true);
          const plotEl = containerRef.current as unknown as {
            on?: (ev: string, fn: (d: { points?: PlotlyPointClick[] }) => void) => void;
            removeAllListeners?: (ev: string) => void;
          };
          if (plotEl.removeAllListeners) {
            plotEl.removeAllListeners("plotly_click");
          }
          if (plotEl.on) {
            plotEl.on("plotly_click", (evt) => {
              if (evt.points && evt.points.length > 0 && clickRef.current) {
                clickRef.current(evt.points[0]);
              }
            });
          }
        });
      })
      .catch((err: unknown) => {
        if (active) {
          setLoadErr(err instanceof Error ? err.message : "Chart render error");
        }
      });

    return () => {
      active = false;
    };
  }, [data, layout, config]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (
        window.Plotly &&
        el &&
        el.isConnected &&
        el.offsetParent !== null &&
        el.classList.contains("js-plotly-plot")
      ) {
        try {
          window.Plotly.Plots.resize(el);
        } catch {
          // Ignore transient resize calls during route unmount
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (loadErr) {
    return (
      <div
        style={{ height }}
        className={`flex items-center justify-center rounded-xl border border-rose-500/30 bg-rose-950/20 text-sm text-rose-300 ${className}`}
      >
        {loadErr}
      </div>
    );
  }

  return (
    <div className={`relative w-full ${className}`} style={{ height }}>
      {!ready && (
        <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-slate-900/40">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent" />
        </div>
      )}
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
