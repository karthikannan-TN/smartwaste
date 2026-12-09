import type {
  ClustersResponse,
  ContainerDetailResponse,
  HealthResponse,
  HotspotMapResponse,
  ModelAnalysisResponse,
  OverviewResponse,
  TemporalResponse,
} from "./types";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`API ${res.status}: ${body || res.statusText}`);
  }
  return (await res.json()) as T;
}

export const api = {
  health: () => fetchJson<HealthResponse>("/api/health"),
  overview: (epsMeters = 800, minSamples = 4) =>
    fetchJson<OverviewResponse>(`/api/overview?eps_meters=${epsMeters}&min_samples=${minSamples}`),
  cleaningAudit: () => fetchJson<Record<string, unknown>>("/api/cleaning-audit"),
  hotspotMap: (params: {
    epsMeters?: number;
    minSamples?: number;
    mode?: "site_deduplicated" | "naive_container";
    wasteType?: string;
    hotspotTier?: string;
    clusterId?: number | null;
  }) => {
    const q = new URLSearchParams();
    q.set("eps_meters", String(params.epsMeters ?? 800));
    q.set("min_samples", String(params.minSamples ?? 4));
    q.set("mode", params.mode ?? "site_deduplicated");
    if (params.wasteType && params.wasteType !== "all") q.set("waste_type", params.wasteType);
    if (params.hotspotTier && params.hotspotTier !== "all") q.set("hotspot_tier", params.hotspotTier);
    if (params.clusterId !== undefined && params.clusterId !== null) {
      q.set("cluster_id", String(params.clusterId));
    }
    return fetchJson<HotspotMapResponse>(`/api/hotspot-map?${q.toString()}`);
  },
  temporal: () => fetchJson<TemporalResponse>("/api/temporal"),
  clusters: (epsMeters = 800, minSamples = 4, mode: "site_deduplicated" | "naive_container" = "site_deduplicated") =>
    fetchJson<ClustersResponse>(
      `/api/clusters?eps_meters=${epsMeters}&min_samples=${minSamples}&mode=${mode}`
    ),
  modelAnalysis: () => fetchJson<ModelAnalysisResponse>("/api/model-analysis"),
  containerDetail: (containerId: number, epsMeters = 800, minSamples = 4) =>
    fetchJson<ContainerDetailResponse>(
      `/api/containers/${containerId}?eps_meters=${epsMeters}&min_samples=${minSamples}`
    ),
};
