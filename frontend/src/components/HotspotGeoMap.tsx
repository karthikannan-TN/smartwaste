"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Compass, Layers, Minus, Plus, RotateCcw } from "lucide-react";
import { PlotlyChart, type PlotlyPointClick } from "./PlotlyChart";
import { getClusterColor, TIER_COLORS } from "@/lib/colors";
import type { ClusterSummary, ContainerRecord, SiteRecord } from "@/lib/types";

interface HotspotGeoMapProps {
  sites: SiteRecord[];
  clusters: ClusterSummary[];
  colorBy: "hotspot" | "cluster" | "waste_type";
  entityMode: "sites" | "containers";
  showHulls?: boolean;
  height?: number;
  onSelectContainer: (containerId: number) => void;
}

const TILE_SIZE = 256;

type BasemapProvider = "carto" | "osm" | "vector";

function latLonToWorld(lat: number, lon: number, zoom: number): [number, number] {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const x = ((lon + 180) / 360) * scale;
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return [x, y];
}

function worldToLatLon(x: number, y: number, zoom: number): [number, number] {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lon = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return [lat, lon];
}

function projectToScreen(
  lat: number,
  lon: number,
  zoom: number,
  centerWorldX: number,
  centerWorldY: number,
  width: number,
  height: number
): [number, number] {
  const [wx, wy] = latLonToWorld(lat, lon, zoom);
  return [width / 2 + (wx - centerWorldX), height / 2 + (wy - centerWorldY)];
}

function offsetCoLocated(lat: number, lon: number, index: number, total: number): [number, number] {
  if (total <= 1) return [lat, lon];
  const angle = (2 * Math.PI * index) / total;
  const radiusDeg = 0.00014;
  return [lat + radiusDeg * Math.sin(angle), lon + radiusDeg * Math.cos(angle)];
}

interface HoverTip {
  x: number;
  y: number;
  title: string;
  lines: string[];
}

export function HotspotGeoMap({
  sites,
  clusters,
  colorBy,
  entityMode,
  showHulls = true,
  height = 580,
  onSelectContainer,
}: HotspotGeoMapProps) {
  const [mapMode, setMapMode] = useState<"interactive" | "plotly">("interactive");
  const [basemap, setBasemap] = useState<BasemapProvider>("carto");
  const [failedTileCount, setFailedTileCount] = useState(0);

  const defaultCenter = useMemo(() => {
    if (!sites.length) return { lat: 39.335, lon: -8.92 };
    const lat = sites.reduce((s, a) => s + a.latitude, 0) / sites.length;
    const lon = sites.reduce((s, a) => s + a.longitude, 0) / sites.length;
    return { lat, lon };
  }, [sites]);

  const [zoom, setZoom] = useState<number>(11.8);
  const [center, setCenter] = useState<{ lat: number; lon: number } | null>(null);
  const [hoverTip, setHoverTip] = useState<HoverTip | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    startWorldX: number;
    startWorldY: number;
  } | null>(null);

  const [viewWidth, setViewWidth] = useState<number>(900);
  const viewSize = useMemo(() => ({ w: viewWidth, h: height }), [viewWidth, height]);

  // Responsive ResizeObserver for map container width
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      if (el.clientWidth > 0) {
        setViewWidth(el.clientWidth);
      }
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mapMode]);

  // Non-passive wheel listener so map zoom does not scroll page or emit passive warnings
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapMode !== "interactive") return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.45 : -0.45;
      setZoom((z) => Math.max(9.5, Math.min(16.5, Number((z + delta).toFixed(2)))));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [mapMode]);

  const activeCenter = center ?? defaultCenter;
  const [centerWorldX, centerWorldY] = useMemo(
    () => latLonToWorld(activeCenter.lat, activeCenter.lon, zoom),
    [activeCenter.lat, activeCenter.lon, zoom]
  );

  const tilesBlocked = basemap === "vector" || failedTileCount >= 4;
  const tileZoom = Math.max(8, Math.min(18, Math.round(zoom)));

  const tiles = useMemo(() => {
    if (tilesBlocked) return [];
    const [cx, cy] = latLonToWorld(activeCenter.lat, activeCenter.lon, tileZoom);
    const factor = Math.pow(2, zoom - tileZoom);
    const halfW = viewSize.w / 2 / factor;
    const halfH = viewSize.h / 2 / factor;
    const minTx = Math.floor((cx - halfW) / TILE_SIZE);
    const maxTx = Math.floor((cx + halfW) / TILE_SIZE);
    const minTy = Math.floor((cy - halfH) / TILE_SIZE);
    const maxTy = Math.floor((cy + halfH) / TILE_SIZE);
    const maxTileIdx = Math.pow(2, tileZoom);

    const list: { key: string; url: string; left: number; top: number; size: number }[] = [];
    for (let tx = minTx; tx <= maxTx; tx++) {
      for (let ty = minTy; ty <= maxTy; ty++) {
        if (ty < 0 || ty >= maxTileIdx) continue;
        const wrappedTx = ((tx % maxTileIdx) + maxTileIdx) % maxTileIdx;
        const left = viewSize.w / 2 + (tx * TILE_SIZE - cx) * factor;
        const top = viewSize.h / 2 + (ty * TILE_SIZE - cy) * factor;
        const sub = ["a", "b", "c"][Math.abs(tx + ty) % 3];
        const url =
          basemap === "osm"
            ? `https://tile.openstreetmap.org/${tileZoom}/${wrappedTx}/${ty}.png`
            : `https://${sub}.basemaps.cartocdn.com/dark_all/${tileZoom}/${wrappedTx}/${ty}.png`;
        list.push({
          key: `${basemap}-${tileZoom}-${tx}-${ty}`,
          url,
          left,
          top,
          size: TILE_SIZE * factor + 0.6,
        });
      }
    }
    return list;
  }, [tilesBlocked, basemap, activeCenter.lat, activeCenter.lon, zoom, tileZoom, viewSize.w, viewSize.h]);

  const scaleBar = useMemo(() => {
    const metersPerPixel =
      (156543.03392 * Math.cos((activeCenter.lat * Math.PI) / 180)) / Math.pow(2, zoom);
    const targetMeters =
      metersPerPixel * 110 > 1500 ? 2000 : metersPerPixel * 110 > 650 ? 1000 : 500;
    const px = targetMeters / metersPerPixel;
    return {
      label: targetMeters >= 1000 ? `${targetMeters / 1000} km` : `${targetMeters} m`,
      px: Math.max(36, Math.min(180, px)),
    };
  }, [activeCenter.lat, zoom]);

  const graticules = useMemo(() => {
    const lines: { x1: number; y1: number; x2: number; y2: number; label: string; isLat: boolean }[] = [];
    for (let lat = 39.2; lat <= 39.5; lat += 0.05) {
      const [, y] = projectToScreen(
        lat,
        activeCenter.lon,
        zoom,
        centerWorldX,
        centerWorldY,
        viewSize.w,
        viewSize.h
      );
      if (y >= 0 && y <= viewSize.h) {
        lines.push({ x1: 0, y1: y, x2: viewSize.w, y2: y, label: `${lat.toFixed(2)}°N`, isLat: true });
      }
    }
    for (let lon = -9.05; lon <= -8.75; lon += 0.05) {
      const [x] = projectToScreen(
        activeCenter.lat,
        lon,
        zoom,
        centerWorldX,
        centerWorldY,
        viewSize.w,
        viewSize.h
      );
      if (x >= 0 && x <= viewSize.w) {
        lines.push({ x1: x, y1: 0, x2: x, y2: viewSize.h, label: `${lon.toFixed(2)}°E`, isLat: false });
      }
    }
    return lines;
  }, [activeCenter.lat, activeCenter.lon, zoom, centerWorldX, centerWorldY, viewSize.w, viewSize.h]);

  const renderedHulls = useMemo(() => {
    if (!showHulls) return [];
    return clusters
      .filter((cl) => cl.hull && cl.hull.length >= 3)
      .map((cl) => {
        const pts = cl.hull
          .map(([lat, lon]) => {
            const [sx, sy] = projectToScreen(
              lat,
              lon,
              zoom,
              centerWorldX,
              centerWorldY,
              viewSize.w,
              viewSize.h
            );
            return `${sx.toFixed(1)},${sy.toFixed(1)}`;
          })
          .join(" ");
        return {
          cluster_id: cl.cluster_id,
          pts,
          color: getClusterColor(cl.cluster_id),
        };
      });
  }, [showHulls, clusters, zoom, centerWorldX, centerWorldY, viewSize.w, viewSize.h]);

  const renderedCentroids = useMemo(() => {
    return clusters.map((cl) => {
      const [cx, cy] = projectToScreen(
        cl.centroid_lat,
        cl.centroid_lon,
        zoom,
        centerWorldX,
        centerWorldY,
        viewSize.w,
        viewSize.h
      );
      return {
        cluster_id: cl.cluster_id,
        cx,
        cy,
        color: getClusterColor(cl.cluster_id),
      };
    });
  }, [clusters, zoom, centerWorldX, centerWorldY, viewSize.w, viewSize.h]);

  const renderedMarkers = useMemo(() => {
    if (entityMode === "sites") {
      return sites.map((s) => {
        const [sx, sy] = projectToScreen(
          s.latitude,
          s.longitude,
          zoom,
          centerWorldX,
          centerWorldY,
          viewSize.w,
          viewSize.h
        );
        const color =
          colorBy === "cluster"
            ? getClusterColor(s.cluster_id)
            : colorBy === "waste_type"
              ? new Set(s.containers.map((c) => c.waste_type)).size > 1
                ? "#06b6d4"
                : s.containers[0]?.waste_type === "Paper & Cardboard"
                  ? "#10b981"
                  : "#f59e0b"
              : TIER_COLORS[s.dominant_tier] ?? "#06b6d4";
        return {
          key: s.site_id,
          sx,
          sy,
          r: 4.5 + s.container_count * 1.6 + s.max_hotspot_score * 0.04,
          color,
          containerId: s.containers[0]?.container_id ?? 0,
          title: `${s.site_id} • ${s.cluster_id === -1 ? "Noise" : `Cluster ${s.cluster_id + 1}`}`,
          lines: [
            `Coords: ${s.latitude.toFixed(5)}, ${s.longitude.toFixed(5)}`,
            ...s.containers.map(
              (c) => `ID ${c.container_id} (${c.waste_type}): Score ${c.hotspot_score} [${c.hotspot_tier}]`
            ),
            "Click marker to inspect container",
          ],
        };
      });
    }

    const items: {
      key: string;
      sx: number;
      sy: number;
      r: number;
      color: string;
      containerId: number;
      title: string;
      lines: string[];
    }[] = [];

    for (const s of sites) {
      s.containers.forEach((c: ContainerRecord, idx: number) => {
        const [latO, lonO] = offsetCoLocated(s.latitude, s.longitude, idx, s.containers.length);
        const [sx, sy] = projectToScreen(
          latO,
          lonO,
          zoom,
          centerWorldX,
          centerWorldY,
          viewSize.w,
          viewSize.h
        );
        const color =
          colorBy === "cluster"
            ? getClusterColor(c.cluster_id)
            : colorBy === "waste_type"
              ? c.waste_type === "Paper & Cardboard"
                ? "#10b981"
                : "#06b6d4"
              : TIER_COLORS[c.hotspot_tier] ?? "#06b6d4";
        items.push({
          key: String(c.container_id),
          sx,
          sy,
          r: 4 + c.hotspot_score * 0.065,
          color,
          containerId: c.container_id,
          title: `Container #${c.container_id} (${c.site_id})`,
          lines: [
            `${c.waste_type} • ${c.capacity_liters} L`,
            `Hotspot Score: ${c.hotspot_score} (${c.hotspot_tier})`,
            `Mean Fill: ${c.mean_fill}% | 100%: ${c.pct_clamped_100}% | ${c.avg_fill_rate_per_day}%/d`,
            `Cluster: ${c.cluster_id === -1 ? "Noise" : `Cluster ${c.cluster_id + 1}`}`,
            "Click to open full time-series telemetry",
          ],
        });
      });
    }
    return items;
  }, [sites, entityMode, colorBy, zoom, centerWorldX, centerWorldY, viewSize.w, viewSize.h]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    dragRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      startWorldX: centerWorldX,
      startWorldY: centerWorldY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current?.dragging) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const [newLat, newLon] = worldToLatLon(
      dragRef.current.startWorldX - dx,
      dragRef.current.startWorldY - dy,
      zoom
    );
    setCenter({ lat: newLat, lon: newLon });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const plotlyTraces = useMemo(() => {
    const out: Record<string, unknown>[] = [];
    if (showHulls) {
      for (const cl of clusters) {
        if (!cl.hull || cl.hull.length < 3) continue;
        const closed = [...cl.hull, cl.hull[0]];
        const col = getClusterColor(cl.cluster_id);
        out.push({
          type: "scatter",
          mode: "lines",
          x: closed.map((p) => p[1]),
          y: closed.map((p) => p[0]),
          fill: "toself",
          fillcolor: `${col}22`,
          line: { color: col, width: 1.5, dash: "dot" },
          hoverinfo: "text",
          text: `${cl.label}: ${cl.site_count} sites (${cl.container_count} bins)`,
          showlegend: false,
        });
      }
    }

    const xs: number[] = [];
    const ys: number[] = [];
    const cols: string[] = [];
    const sizes: number[] = [];
    const custom: number[] = [];
    const texts: string[] = [];

    for (const s of sites) {
      s.containers.forEach((c, idx) => {
        const [latO, lonO] =
          entityMode === "containers"
            ? offsetCoLocated(s.latitude, s.longitude, idx, s.containers.length)
            : [s.latitude, s.longitude];
        if (entityMode === "sites" && idx > 0) return;
        ys.push(latO);
        xs.push(lonO);
        custom.push(c.container_id);
        sizes.push(8 + c.hotspot_score * 0.13);
        cols.push(
          colorBy === "cluster"
            ? getClusterColor(c.cluster_id)
            : colorBy === "waste_type"
              ? c.waste_type === "Paper & Cardboard"
                ? "#10b981"
                : "#06b6d4"
              : TIER_COLORS[c.hotspot_tier] ?? "#06b6d4"
        );
        texts.push(
          `<b>#${c.container_id}</b> (${c.site_id})<br>${c.waste_type}<br>Hotspot: ${c.hotspot_score} (${c.hotspot_tier})`
        );
      });
    }

    out.push({
      type: "scatter",
      mode: "markers",
      x: xs,
      y: ys,
      customdata: custom,
      text: texts,
      hoverinfo: "text",
      marker: { size: sizes, color: cols, opacity: 0.9, line: { color: "#04080f", width: 0.8 } },
    });

    if (clusters.length > 0) {
      out.push({
        type: "scatter",
        mode: "text",
        x: clusters.map((c) => c.centroid_lon),
        y: clusters.map((c) => c.centroid_lat),
        text: clusters.map((c) => `C${c.cluster_id + 1}`),
        textfont: { color: "#f8fafc", size: 11, family: "JetBrains Mono, monospace" },
        hoverinfo: "skip",
      });
    }

    return out;
  }, [sites, clusters, colorBy, entityMode, showHulls]);

  const handlePlotlyClick = (pt: PlotlyPointClick) => {
    if (typeof pt.customdata === "number" && pt.customdata > 0) {
      onSelectContainer(pt.customdata);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Compass className="h-4 w-4 text-emerald-400" />
          <span>
            {mapMode === "interactive"
              ? "Drag to pan, scroll to zoom • Click any marker to inspect container telemetry"
              : "Plotly Spatial Coordinate Projection • Click any point to inspect"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mapMode === "interactive" && (
            <select
              value={basemap}
              onChange={(e) => {
                setBasemap(e.target.value as BasemapProvider);
                setFailedTileCount(0);
              }}
              aria-label="Basemap Layer"
              className="rounded-xl border border-slate-800 bg-slate-950/80 px-2.5 py-1 text-xs text-slate-300 focus:border-emerald-500/50 focus:outline-none"
            >
              <option value="carto">CARTO Dark Matter</option>
              <option value="osm">OSM Dark Inverted</option>
              <option value="vector">Offline Vector Grid</option>
            </select>
          )}
          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950/70 p-1 text-xs">
            <button
              type="button"
              onClick={() => setMapMode("interactive")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition ${
                mapMode === "interactive"
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Layers className="h-3.5 w-3.5" /> Interactive Geo Map
            </button>
            <button
              type="button"
              onClick={() => setMapMode("plotly")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition ${
                mapMode === "plotly"
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Plotly Spatial
            </button>
          </div>
        </div>
      </div>

      {mapMode === "interactive" ? (
        <div
          ref={containerRef}
          style={{ height }}
          className="relative w-full select-none overflow-hidden rounded-2xl border border-slate-800/80 bg-[#050b14]"
        >
          {!tilesBlocked && (
            <div className="pointer-events-none absolute inset-0">
              {tiles.map((t) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={t.key}
                  src={t.url}
                  alt=""
                  draggable={false}
                  onError={() => setFailedTileCount((c) => c + 1)}
                  style={{
                    position: "absolute",
                    left: t.left,
                    top: t.top,
                    width: t.size,
                    height: t.size,
                    opacity: 0.82,
                    filter:
                      basemap === "osm"
                        ? "invert(92%) hue-rotate(180deg) brightness(0.86) contrast(0.95) saturate(0.6)"
                        : undefined,
                  }}
                />
              ))}
            </div>
          )}

          <svg
            ref={svgRef}
            viewBox={`0 0 ${viewSize.w} ${viewSize.h}`}
            className="absolute inset-0 h-full w-full cursor-grab active:cursor-grabbing"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              handlePointerUp();
              setHoverTip(null);
            }}
          >
            {graticules.map((g, idx) => (
              <g key={idx}>
                <line
                  x1={g.x1}
                  y1={g.y1}
                  x2={g.x2}
                  y2={g.y2}
                  stroke={tilesBlocked ? "rgba(56, 189, 248, 0.14)" : "rgba(56, 189, 248, 0.08)"}
                  strokeDasharray="4 4"
                />
                <text
                  x={g.isLat ? 8 : g.x1 + 4}
                  y={g.isLat ? g.y1 - 4 : viewSize.h - 8}
                  fill="rgba(148, 163, 184, 0.55)"
                  fontSize="10"
                  fontFamily="monospace"
                >
                  {g.label}
                </text>
              </g>
            ))}

            {renderedHulls.map((h) => (
              <polygon
                key={h.cluster_id}
                points={h.pts}
                fill={`${h.color}24`}
                stroke={h.color}
                strokeWidth={1.6}
                strokeDasharray="4 3"
              />
            ))}

            {renderedMarkers.map((m) => (
              <circle
                key={m.key}
                cx={m.sx}
                cy={m.sy}
                r={m.r}
                fill={m.color}
                fillOpacity={0.9}
                stroke="#04080f"
                strokeWidth={1.1}
                className="cursor-pointer transition-opacity hover:opacity-100"
                onMouseEnter={() =>
                  setHoverTip({ x: m.sx, y: m.sy, title: m.title, lines: m.lines })
                }
                onMouseLeave={() => setHoverTip(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  if (m.containerId > 0) onSelectContainer(m.containerId);
                }}
              />
            ))}

            {renderedCentroids.map((cl) => (
              <g key={`lbl-${cl.cluster_id}`} className="pointer-events-none">
                <rect
                  x={cl.cx - 14}
                  y={cl.cy - 9}
                  width={28}
                  height={18}
                  rx={6}
                  fill="rgba(4, 8, 15, 0.85)"
                  stroke={cl.color}
                  strokeWidth={1}
                />
                <text
                  x={cl.cx}
                  y={cl.cy + 3.5}
                  textAnchor="middle"
                  fill="#f8fafc"
                  fontSize="10"
                  fontWeight="bold"
                  fontFamily="monospace"
                >
                  C{cl.cluster_id + 1}
                </text>
              </g>
            ))}
          </svg>

          {/* Zoom Controls */}
          <div className="absolute right-3 top-3 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(16.5, Number((z + 0.7).toFixed(2))))}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-950/90 text-slate-200 hover:border-emerald-400"
              aria-label="Zoom In"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(9.5, Number((z - 0.7).toFixed(2))))}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-950/90 text-slate-200 hover:border-emerald-400"
              aria-label="Zoom Out"
            >
              <Minus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(11.8);
                setCenter(null);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-950/90 text-slate-200 hover:border-cyan-400"
              aria-label="Reset View"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Scale Bar & Attribution */}
          <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-3 rounded-xl border border-slate-800/80 bg-slate-950/85 px-3 py-1.5 text-[11px] text-slate-300">
            <div className="flex flex-col items-start">
              <div
                style={{ width: scaleBar.px }}
                className="h-1.5 border-b-2 border-l-2 border-r-2 border-emerald-400"
              />
              <span className="mt-0.5 font-mono text-[10px] text-emerald-300">
                {scaleBar.label}
              </span>
            </div>
            <span className="text-slate-500">|</span>
            <span className="font-mono text-[10px] text-slate-400">
              {tilesBlocked
                ? "Offline Vector Coordinate Grid"
                : basemap === "osm"
                  ? "© OpenStreetMap (Dark Filter)"
                  : "© OpenStreetMap © CARTO"}
            </span>
          </div>

          {/* Hover Tooltip */}
          {hoverTip && (
            <div
              style={{
                left: Math.min(viewSize.w - 270, Math.max(12, hoverTip.x + 12)),
                top: Math.max(12, Math.min(viewSize.h - 140, hoverTip.y - 16)),
              }}
              className="pointer-events-none absolute z-20 w-64 rounded-xl border border-emerald-500/40 bg-[#060d18]/95 p-3 text-xs shadow-2xl backdrop-blur"
            >
              <div className="font-mono font-bold text-emerald-300">{hoverTip.title}</div>
              <div className="mt-1 space-y-0.5 text-[11px] text-slate-300">
                {hoverTip.lines.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-800/80 bg-[#050b14]">
          <PlotlyChart
            data={plotlyTraces}
            height={height}
            onPointClick={handlePlotlyClick}
            layout={{
              margin: { t: 18, r: 18, b: 44, l: 62 },
              showlegend: false,
              xaxis: { title: { text: "Longitude (°E)" } },
              yaxis: {
                title: { text: "Latitude (°N)" },
                scaleanchor: "x",
                scaleratio: 1.28,
              },
            }}
          />
        </div>
      )}
    </div>
  );
}
