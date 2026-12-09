export interface HealthResponse {
  status: string;
  dataset_ready: boolean;
  raw_files_count: number;
  containers_loaded: number;
  unique_sites: number;
  corrected_readings: number;
  corrected_collections: number;
}

export interface ContainerRecord {
  container_id: number;
  site_id: string;
  site_container_count: number;
  co_located_ids: string;
  latitude: number;
  longitude: number;
  capacity_liters: number;
  waste_type: string;
  waste_type_pt: string;
  start_date: string;
  end_date: string;
  span_days: number;
  fill_rows_corrected: number;
  fill_rows_uncorrected: number;
  is_prefix_truncated: boolean;
  readings_per_day: number;
  median_sampling_hours: number;
  mean_fill: number;
  median_fill: number;
  p90_fill: number;
  std_fill: number;
  pct_clamped_100: number;
  pct_ge_80: number;
  avg_fill_rate_per_day: number;
  median_fill_rate_per_day: number;
  estimated_daily_liters: number;
  avg_cycle_peak_fill: number;
  total_collections_corrected: number;
  total_collections_uncorrected: number;
  collection_delta: number;
  collections_per_month: number;
  avg_collection_interval_days: number | null;
  median_collection_interval_days: number | null;
  avg_fill_at_collection: number | null;
  pct_collections_at_100: number;
  pct_collections_ge_80: number;
  avg_dist_corrected: number | null;
  spearman_corrected: number | null;
  avg_dist_uncorrected: number | null;
  spearman_uncorrected: number | null;
  unlogged_drop_rate_corrected: number;
  unlogged_drop_rate_uncorrected: number;
  gaps_gt_7d: number;
  gaps_gt_30d: number;
  max_gap_days: number;
  max_flatline_run: number;
  oob_end_pointer: number;
  cidx_non_monotonic: number;
  cidx_gaps: number;
  duplicate_timestamps: number;
  data_quality_score: number;
  contrib_overflow_exposure: number;
  contrib_mean_fill_intensity: number;
  contrib_fill_velocity: number;
  contrib_pre_collection_overflow: number;
  contrib_collection_demand: number;
  hotspot_score: number;
  hotspot_tier: "Critical" | "High" | "Moderate" | "Low";
  hotspot_rank: number;
  cluster_id: number;
}

export interface ClusterSummary {
  cluster_id: number;
  label: string;
  site_count: number;
  container_count: number;
  centroid_lat: number;
  centroid_lon: number;
  radius_m: number;
  hull: [number, number][];
  mean_fill: number;
  mean_hotspot_score: number;
  max_hotspot_score: number;
  pct_clamped_100: number;
  avg_fill_rate_per_day: number;
  total_capacity_liters: number;
  total_collections: number;
  paper_count: number;
  mixed_count: number;
  critical_count: number;
  high_count: number;
  dominant_waste_type: string;
}

export interface SiteRecord {
  site_id: string;
  latitude: number;
  longitude: number;
  cluster_id: number;
  container_count: number;
  max_hotspot_score: number;
  mean_hotspot_score: number;
  mean_fill: number;
  dominant_tier: string;
  total_capacity_liters: number;
  containers: ContainerRecord[];
}

export interface CleaningDecision {
  id: string;
  title: string;
  summary: string;
  impact: string;
}

export interface MonthlyPoint {
  month: string;
  mean_fill: number;
  mean_fill_uncorrected: number;
  pct_clamped_100: number;
  pct_ge_80: number;
  readings_corrected: number;
  readings_uncorrected: number;
  collections_corrected: number;
  collections_uncorrected: number;
}

export interface OverviewResponse {
  kpis: {
    total_containers: number;
    unique_sites: number;
    co_located_sites: number;
    total_raw_files: number;
    corrected_readings: number;
    uncorrected_readings: number;
    corrected_collections: number;
    uncorrected_collections: number;
    mean_fill_pct: number;
    median_fill_pct: number;
    pct_clamped_100: number;
    mean_hotspot_score: number;
    critical_hotspots: number;
    high_hotspots: number;
    active_clusters: number;
    noise_sites: number;
    silhouette_score: number | null;
    mean_avg_dist_corrected: number;
    mean_avg_dist_uncorrected: number;
    mean_spearman_corrected: number;
    mean_spearman_uncorrected: number;
    median_collection_interval_days: number;
    date_range: { start: string; end: string };
  };
  waste_type_summary: {
    waste_type: string;
    waste_type_pt: string;
    container_count: number;
    mean_fill: number;
    mean_hotspot_score: number;
    pct_clamped_100: number;
    avg_fill_rate_per_day: number;
    total_collections: number;
    total_capacity_liters: number;
    critical_count: number;
  }[];
  capacity_summary: {
    capacity_liters: number;
    container_count: number;
    mean_fill: number;
    mean_hotspot_score: number;
    avg_fill_rate_per_day: number;
  }[];
  tier_distribution: {
    tier: string;
    count: number;
    pct: number;
    mean_score: number;
  }[];
  hotspot_tier_thresholds: {
    Critical: number;
    High: number;
    Moderate: number;
    weights: Record<string, number>;
  };
  top_hotspots: ContainerRecord[];
  top_clusters: ClusterSummary[];
  monthly_trend: MonthlyPoint[];
  cleaning_highlights: CleaningDecision[];
}

export interface HotspotMapResponse {
  params: {
    eps_meters: number;
    min_samples: number;
    mode: string;
  };
  metrics: {
    n_clusters: number;
    n_noise: number;
    noise_pct: number;
    clustered_count: number;
    silhouette_score: number | null;
    davies_bouldin_score: number | null;
    calinski_harabasz_score: number | null;
    site_count_total: number;
    container_count_total: number;
    noise_sites: number;
    noise_containers: number;
    noise_containers_pct: number;
    noise_mean_hotspot_score: number;
    clustered_mean_hotspot_score: number;
  };
  clusters: ClusterSummary[];
  sites: SiteRecord[];
}

export interface TemporalResponse {
  generated_at: string;
  monthly_series: MonthlyPoint[];
  monthly_by_waste_type: {
    month: string;
    waste_type: string;
    mean_fill: number;
    pct_clamped_100: number;
    readings: number;
    collections: number;
  }[];
  dow_names: string[];
  dow_hour_mean_fill: (number | null)[][];
  dow_hour_clamped_pct: number[][];
  dow_hour_counts: number[][];
  dow_summary: {
    day_index: number;
    day: string;
    mean_fill: number;
    pct_clamped_100: number;
    readings: number;
    collections: number;
  }[];
  hourly_collection_counts: number[];
  fill_histogram: {
    fill: number;
    count_corrected: number;
    count_uncorrected: number;
    is_clamping_gap: boolean;
  }[];
  avg_dist_distribution: { bin: string; corrected: number; uncorrected: number }[];
  spearman_distribution: { bin: string; corrected: number; uncorrected: number }[];
  collection_interval_distribution: { bin: string; corrected: number; uncorrected: number }[];
  audit_summary: {
    corrected_readings: number;
    uncorrected_readings: number;
    corrected_collections: number;
    uncorrected_collections: number;
    gaps_gt_7d: number;
    gaps_gt_30d: number;
    flatline_runs_ge_50: number;
    max_flatline_run: number;
    max_flatline_cid: number | null;
    missing_84_99_count: number;
    interval_stats_corrected: Record<string, number>;
    interval_stats_uncorrected: Record<string, number>;
  };
}

export interface ClustersResponse {
  params: {
    eps_meters: number;
    min_samples: number;
    mode: string;
  };
  metrics: HotspotMapResponse["metrics"];
  clusters: ClusterSummary[];
  comparison: {
    clustered: {
      containers: number;
      mean_fill: number;
      mean_hotspot_score: number;
      pct_clamped_100: number;
      collections_per_month: number;
    };
    noise: {
      containers: number;
      mean_fill: number;
      mean_hotspot_score: number;
      pct_clamped_100: number;
      collections_per_month: number;
    };
  };
  site_multiplicity: Record<string, number>;
  containers: ContainerRecord[];
}

export interface SensitivityRow {
  eps_meters: number;
  min_samples: number;
  site_clusters: number;
  site_noise: number;
  site_noise_pct: number;
  site_silhouette: number | null;
  site_davies_bouldin: number | null;
  site_calinski_harabasz: number | null;
  naive_clusters: number;
  naive_noise: number;
  naive_noise_pct: number;
  naive_silhouette: number | null;
  naive_single_site_clusters: number;
}

export interface ModelAnalysisResponse {
  k_distance_indices: number[];
  k_distance_curves: Record<string, number[]>;
  k_distance_summary: {
    k: number;
    min_m: number;
    p25_m: number;
    median_m: number;
    p75_m: number;
    p90_m: number;
    max_m: number;
  }[];
  sensitivity_grid: SensitivityRow[];
  eps_grid_meters: number[];
  min_samples_grid: number[];
  feature_diagnostics: {
    feature: string;
    label: string;
    mean: number;
    std: number;
    p25: number;
    median: number;
    p75: number;
    pearson_with_hotspot: number;
    spearman_with_hotspot: number;
  }[];
  tier_component_breakdown: {
    tier: string;
    count: number;
    mean_hotspot_score: number;
    overflow_exposure: number;
    mean_fill_intensity: number;
    fill_velocity: number;
    pre_collection_overflow: number;
    collection_demand: number;
  }[];
  robustness: {
    corrected: Record<string, unknown>;
    uncorrected: Record<string, unknown>;
    avg_dist_distribution: { bin: string; corrected: number; uncorrected: number }[];
    spearman_distribution: { bin: string; corrected: number; uncorrected: number }[];
  };
  collection_shift_examples: {
    container_id: number;
    waste_type: string;
    total_collections_corrected: number;
    total_collections_uncorrected: number;
    collection_delta: number;
    avg_dist_corrected: number | null;
    avg_dist_uncorrected: number | null;
    spearman_corrected: number | null;
    spearman_uncorrected: number | null;
    is_prefix_truncated: boolean;
  }[];
  cleaning_decisions: CleaningDecision[];
  hotspot_weights: {
    Critical: number;
    High: number;
    Moderate: number;
    weights: Record<string, number>;
  };
}

export interface ContainerDetailResponse {
  container: ContainerRecord;
  co_located_containers: ContainerRecord[];
  series: {
    fill_corrected: {
      date: string;
      fill: number;
      rec: number;
      cycle_id: number;
      raw_cidx: number | null;
      max: number | null;
      min: number | null;
      mean: number | null;
    }[];
    fill_uncorrected: {
      date: string;
      fill: number;
      rec: number;
    }[];
    recs_corrected: {
      date: string;
      end_pointer: number;
      is_oob: boolean;
      avg_dist: number | null;
      spearman: number | null;
    }[];
    recs_uncorrected: {
      date: string;
      end_pointer: number;
      is_oob: boolean;
      avg_dist: number | null;
      spearman: number | null;
    }[];
    duplicates_resolved_corrected: number;
    duplicates_resolved_uncorrected: number;
  };
}
