export const TIER_COLORS: Record<string, string> = {
  Critical: "#f43f5e", // rose-500
  High: "#f59e0b",     // amber-500
  Moderate: "#06b6d4", // cyan-500
  Low: "#10b981",      // emerald-500
};

export const TIER_BADGE_CLASSES: Record<string, string> = {
  Critical: "bg-rose-500/15 text-rose-300 border-rose-500/35",
  High: "bg-amber-500/15 text-amber-300 border-amber-500/35",
  Moderate: "bg-cyan-500/15 text-cyan-300 border-cyan-500/35",
  Low: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
};

export const CLUSTER_PALETTE = [
  "#10b981", // emerald
  "#06b6d4", // cyan
  "#f43f5e", // rose
  "#f59e0b", // amber
  "#8b5cf6", // violet
  "#3b82f6", // blue
  "#ec4899", // pink
  "#14b8a6", // teal
  "#eab308", // yellow
  "#6366f1", // indigo
  "#84cc16", // lime
  "#fb7185", // rose-400
  "#22d3ee", // cyan-400
  "#34d399", // emerald-400
  "#a78bfa", // violet-400
  "#60a5fa", // blue-400
  "#fbbf24", // amber-400
  "#2dd4bf", // teal-400
];

export function getClusterColor(clusterId: number): string {
  if (clusterId === -1) return "#64748b";
  return CLUSTER_PALETTE[Math.abs(clusterId) % CLUSTER_PALETTE.length];
}
