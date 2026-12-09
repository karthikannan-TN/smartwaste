from __future__ import annotations

import math
from contextlib import asynccontextmanager
from typing import Any

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from .clustering import compute_model_analysis, run_dbscan_clustering
from .config import DEFAULT_EPS_METERS, DEFAULT_MIN_SAMPLES, RAW_DATA_DIR
from .pipeline import load_or_build_processed, load_single_container_series


def _sanitize_json(obj: Any) -> Any:
    """Recursively convert NaN/Inf floats and numpy scalars into JSON-safe Python values."""
    if isinstance(obj, dict):
        return {k: _sanitize_json(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_sanitize_json(v) for v in obj]
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (np.floating, float)):
        val = float(obj)
        return None if (math.isnan(val) or math.isinf(val)) else val
    if isinstance(obj, (np.bool_,)):
        return bool(obj)
    return obj


def _df_to_records(df: pd.DataFrame) -> list[dict[str, Any]]:
    """Convert a DataFrame to JSON-safe list of dicts with NaN replaced by None."""
    clean = df.replace({np.nan: None})
    return _sanitize_json(clean.to_dict(orient="records"))


APP_STATE: dict[str, Any] = {}
CLUSTER_CACHE: dict[tuple[float, int, str], dict[str, Any]] = {}


def _get_clustered(eps_meters: float, min_samples: int, mode: str = "site_deduplicated") -> dict[str, Any]:
    key = (round(float(eps_meters), 2), int(min_samples), str(mode))
    if key not in CLUSTER_CACHE:
        CLUSTER_CACHE[key] = run_dbscan_clustering(
            APP_STATE["containers_df"],
            eps_meters=key[0],
            min_samples=key[1],
            mode=key[2],
        )
    return CLUSTER_CACHE[key]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    data = load_or_build_processed()
    APP_STATE["containers_df"] = data["containers_df"]
    APP_STATE["audit"] = data["audit"]
    APP_STATE["temporal"] = data["temporal"]
    APP_STATE["model_analysis"] = compute_model_analysis(data["containers_df"])
    # Warm default cluster configuration
    _get_clustered(DEFAULT_EPS_METERS, DEFAULT_MIN_SAMPLES, "site_deduplicated")
    yield


app = FastAPI(
    title="SmartWaste AI API",
    description="Environmental Intelligence, Haversine DBSCAN Spatial Clustering & Fill-Level Analytics API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def get_health() -> dict[str, Any]:
    df = APP_STATE["containers_df"]
    audit = APP_STATE["audit"]
    return {
        "status": "ok",
        "dataset_ready": True,
        "raw_files_count": audit["total_raw_files"],
        "containers_loaded": int(len(df)),
        "unique_sites": audit["unique_sites"],
        "corrected_readings": audit["corrected"]["total_fill_rows_clean"],
        "corrected_collections": audit["corrected"]["total_recs_rows"],
    }


@app.get("/api/overview")
def get_overview(
    eps_meters: float = Query(DEFAULT_EPS_METERS, ge=100, le=5000),
    min_samples: int = Query(DEFAULT_MIN_SAMPLES, ge=2, le=15),
) -> dict[str, Any]:
    audit = APP_STATE["audit"]
    temporal = APP_STATE["temporal"]
    clustered = _get_clustered(eps_meters, min_samples, "site_deduplicated")
    df: pd.DataFrame = clustered["containers"]

    # Waste type breakdown
    wt_summary = []
    for wt, grp in df.groupby("waste_type"):
        wt_summary.append(
            {
                "waste_type": wt,
                "waste_type_pt": grp["waste_type_pt"].iloc[0],
                "container_count": int(len(grp)),
                "mean_fill": round(float(grp["mean_fill"].mean()), 2),
                "mean_hotspot_score": round(float(grp["hotspot_score"].mean()), 2),
                "pct_clamped_100": round(float(grp["pct_clamped_100"].mean()), 2),
                "avg_fill_rate_per_day": round(float(grp["avg_fill_rate_per_day"].mean()), 2),
                "total_collections": int(grp["total_collections_corrected"].sum()),
                "total_capacity_liters": int(grp["capacity_liters"].sum()),
                "critical_count": int((grp["hotspot_tier"] == "Critical").sum()),
            }
        )

    # Capacity breakdown
    cap_summary = []
    for cap, grp in df.groupby("capacity_liters"):
        cap_summary.append(
            {
                "capacity_liters": int(cap),
                "container_count": int(len(grp)),
                "mean_fill": round(float(grp["mean_fill"].mean()), 2),
                "mean_hotspot_score": round(float(grp["hotspot_score"].mean()), 2),
                "avg_fill_rate_per_day": round(float(grp["avg_fill_rate_per_day"].mean()), 2),
            }
        )

    tier_counts = []
    for tier in ["Critical", "High", "Moderate", "Low"]:
        sub = df[df["hotspot_tier"] == tier]
        tier_counts.append(
            {
                "tier": tier,
                "count": int(len(sub)),
                "pct": round(100.0 * len(sub) / len(df), 1),
                "mean_score": round(float(sub["hotspot_score"].mean()), 2) if len(sub) else 0.0,
            }
        )

    top_hotspots = _df_to_records(df.sort_values("hotspot_score", ascending=False).head(15))

    # Recent vs earliest monthly fill summary for KPI delta
    monthly = temporal["monthly_series"]
    first_date = df["start_date"].min()
    last_date = df["end_date"].max()

    kpis = {
        "total_containers": int(len(df)),
        "unique_sites": audit["unique_sites"],
        "co_located_sites": audit["co_located_sites"],
        "total_raw_files": audit["total_raw_files"],
        "corrected_readings": audit["corrected"]["total_fill_rows_clean"],
        "uncorrected_readings": audit["uncorrected"]["total_fill_rows_clean"],
        "corrected_collections": audit["corrected"]["total_recs_rows"],
        "uncorrected_collections": audit["uncorrected"]["total_recs_rows"],
        "mean_fill_pct": round(float(df["mean_fill"].mean()), 2),
        "median_fill_pct": round(float(df["median_fill"].median()), 2),
        "pct_clamped_100": round(float(df["pct_clamped_100"].mean()), 2),
        "mean_hotspot_score": round(float(df["hotspot_score"].mean()), 2),
        "critical_hotspots": int((df["hotspot_tier"] == "Critical").sum()),
        "high_hotspots": int((df["hotspot_tier"] == "High").sum()),
        "active_clusters": clustered["metrics"]["n_clusters"],
        "noise_sites": clustered["metrics"]["noise_sites"],
        "silhouette_score": clustered["metrics"]["silhouette_score"],
        "mean_avg_dist_corrected": audit["corrected"]["avg_dist_stats"]["mean"],
        "mean_avg_dist_uncorrected": audit["uncorrected"]["avg_dist_stats"]["mean"],
        "mean_spearman_corrected": audit["corrected"]["spearman_stats"]["mean"],
        "mean_spearman_uncorrected": audit["uncorrected"]["spearman_stats"]["mean"],
        "median_collection_interval_days": audit["corrected"]["interval_stats_days"]["median"],
        "date_range": {"start": first_date[:10], "end": last_date[:10]},
    }

    return _sanitize_json(
        {
            "kpis": kpis,
            "waste_type_summary": wt_summary,
            "capacity_summary": cap_summary,
            "tier_distribution": tier_counts,
            "hotspot_tier_thresholds": audit["hotspot_tier_thresholds"],
            "top_hotspots": top_hotspots,
            "top_clusters": clustered["clusters"][:6],
            "monthly_trend": monthly,
            "cleaning_highlights": audit["cleaning_decisions"][:4],
        }
    )


@app.get("/api/cleaning-audit")
def get_cleaning_audit() -> dict[str, Any]:
    return _sanitize_json(APP_STATE["audit"])


@app.get("/api/containers")
def get_containers(
    eps_meters: float = Query(DEFAULT_EPS_METERS, ge=100, le=5000),
    min_samples: int = Query(DEFAULT_MIN_SAMPLES, ge=2, le=15),
    waste_type: str | None = Query(None),
    capacity: int | None = Query(None),
    hotspot_tier: str | None = Query(None),
    cluster_id: int | None = Query(None),
    search: str | None = Query(None),
    sort_by: str = Query("hotspot_score"),
    sort_dir: str = Query("desc"),
    limit: int = Query(500, ge=1, le=500),
    offset: int = Query(0, ge=0),
) -> dict[str, Any]:
    clustered = _get_clustered(eps_meters, min_samples, "site_deduplicated")
    df: pd.DataFrame = clustered["containers"].copy()

    if waste_type and waste_type != "all":
        df = df[df["waste_type"] == waste_type]
    if capacity is not None:
        df = df[df["capacity_liters"] == capacity]
    if hotspot_tier and hotspot_tier != "all":
        df = df[df["hotspot_tier"] == hotspot_tier]
    if cluster_id is not None:
        df = df[df["cluster_id"] == cluster_id]
    if search:
        q = search.strip().lower()
        df = df[
            df["container_id"].astype(str).str.contains(q)
            | df["site_id"].str.lower().str.contains(q)
            | df["waste_type"].str.lower().str.contains(q)
        ]

    valid_sort_cols = set(df.columns)
    col = sort_by if sort_by in valid_sort_cols else "hotspot_score"
    ascending = sort_dir.lower() == "asc"
    df = df.sort_values(col, ascending=ascending)

    total = int(len(df))
    sliced = df.iloc[offset : offset + limit]
    return _sanitize_json(
        {
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": _df_to_records(sliced),
        }
    )


@app.get("/api/containers/{container_id}")
def get_container_detail(
    container_id: int,
    eps_meters: float = Query(DEFAULT_EPS_METERS, ge=100, le=5000),
    min_samples: int = Query(DEFAULT_MIN_SAMPLES, ge=2, le=15),
) -> dict[str, Any]:
    clustered = _get_clustered(eps_meters, min_samples, "site_deduplicated")
    df: pd.DataFrame = clustered["containers"]
    match = df[df["container_id"] == container_id]
    if match.empty:
        raise HTTPException(status_code=404, detail=f"Container {container_id} not found")

    record = _df_to_records(match)[0]
    site_id = record["site_id"]
    co_located = _df_to_records(
        df[(df["site_id"] == site_id) & (df["container_id"] != container_id)]
    )

    try:
        series = load_single_container_series(container_id, raw_dir=RAW_DATA_DIR)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return _sanitize_json(
        {
            "container": record,
            "co_located_containers": co_located,
            "series": series,
        }
    )


@app.get("/api/hotspot-map")
def get_hotspot_map(
    eps_meters: float = Query(DEFAULT_EPS_METERS, ge=100, le=5000),
    min_samples: int = Query(DEFAULT_MIN_SAMPLES, ge=2, le=15),
    mode: str = Query("site_deduplicated", pattern="^(site_deduplicated|naive_container)$"),
    waste_type: str | None = Query(None),
    hotspot_tier: str | None = Query(None),
    cluster_id: int | None = Query(None),
) -> dict[str, Any]:
    clustered = _get_clustered(eps_meters, min_samples, mode)
    df: pd.DataFrame = clustered["containers"].copy()

    if waste_type and waste_type != "all":
        df = df[df["waste_type"] == waste_type]
    if hotspot_tier and hotspot_tier != "all":
        df = df[df["hotspot_tier"] == hotspot_tier]
    if cluster_id is not None:
        df = df[df["cluster_id"] == cluster_id]

    # Build site-level records enriched with constituent containers for clean co-location rendering
    sites_payload = []
    for site_id, grp in df.groupby("site_id", sort=True):
        grp_sorted = grp.sort_values("hotspot_score", ascending=False)
        sites_payload.append(
            {
                "site_id": site_id,
                "latitude": float(grp_sorted["latitude"].iloc[0]),
                "longitude": float(grp_sorted["longitude"].iloc[0]),
                "cluster_id": int(grp_sorted["cluster_id"].iloc[0]),
                "container_count": int(len(grp_sorted)),
                "max_hotspot_score": round(float(grp_sorted["hotspot_score"].max()), 2),
                "mean_hotspot_score": round(float(grp_sorted["hotspot_score"].mean()), 2),
                "mean_fill": round(float(grp_sorted["mean_fill"].mean()), 2),
                "dominant_tier": grp_sorted["hotspot_tier"].iloc[0],
                "total_capacity_liters": int(grp_sorted["capacity_liters"].sum()),
                "containers": _df_to_records(grp_sorted),
            }
        )

    return _sanitize_json(
        {
            "params": clustered["params"],
            "metrics": clustered["metrics"],
            "clusters": clustered["clusters"],
            "sites": sites_payload,
        }
    )


@app.get("/api/temporal")
def get_temporal() -> dict[str, Any]:
    return _sanitize_json(
        {
            **APP_STATE["temporal"],
            "audit_summary": {
                "corrected_readings": APP_STATE["audit"]["corrected"]["total_fill_rows_clean"],
                "uncorrected_readings": APP_STATE["audit"]["uncorrected"]["total_fill_rows_clean"],
                "corrected_collections": APP_STATE["audit"]["corrected"]["total_recs_rows"],
                "uncorrected_collections": APP_STATE["audit"]["uncorrected"]["total_recs_rows"],
                "gaps_gt_7d": APP_STATE["audit"]["corrected"]["gaps_gt_7d"],
                "gaps_gt_30d": APP_STATE["audit"]["corrected"]["gaps_gt_30d"],
                "flatline_runs_ge_50": APP_STATE["audit"]["corrected"]["flatline_runs_ge_50"],
                "max_flatline_run": APP_STATE["audit"]["corrected"]["max_flatline_run"],
                "max_flatline_cid": APP_STATE["audit"]["corrected"]["max_flatline_cid"],
                "missing_84_99_count": APP_STATE["audit"]["missing_fill_values_84_99_count"],
                "interval_stats_corrected": APP_STATE["audit"]["corrected"]["interval_stats_days"],
                "interval_stats_uncorrected": APP_STATE["audit"]["uncorrected"]["interval_stats_days"],
            },
        }
    )


@app.get("/api/clusters")
def get_clusters(
    eps_meters: float = Query(DEFAULT_EPS_METERS, ge=100, le=5000),
    min_samples: int = Query(DEFAULT_MIN_SAMPLES, ge=2, le=15),
    mode: str = Query("site_deduplicated", pattern="^(site_deduplicated|naive_container)$"),
) -> dict[str, Any]:
    clustered = _get_clustered(eps_meters, min_samples, mode)
    df: pd.DataFrame = clustered["containers"]

    # Also compute site multiplicity summary
    multiplicity = df.groupby("site_id")["container_id"].count().value_counts().to_dict()

    # Noise vs clustered comparison
    noise_df = df[df["cluster_id"] == -1]
    clus_df = df[df["cluster_id"] != -1]

    comparison = {
        "clustered": {
            "containers": int(len(clus_df)),
            "mean_fill": round(float(clus_df["mean_fill"].mean()), 2) if len(clus_df) else 0.0,
            "mean_hotspot_score": round(float(clus_df["hotspot_score"].mean()), 2) if len(clus_df) else 0.0,
            "pct_clamped_100": round(float(clus_df["pct_clamped_100"].mean()), 2) if len(clus_df) else 0.0,
            "collections_per_month": round(float(clus_df["collections_per_month"].mean()), 2) if len(clus_df) else 0.0,
        },
        "noise": {
            "containers": int(len(noise_df)),
            "mean_fill": round(float(noise_df["mean_fill"].mean()), 2) if len(noise_df) else 0.0,
            "mean_hotspot_score": round(float(noise_df["hotspot_score"].mean()), 2) if len(noise_df) else 0.0,
            "pct_clamped_100": round(float(noise_df["pct_clamped_100"].mean()), 2) if len(noise_df) else 0.0,
            "collections_per_month": round(float(noise_df["collections_per_month"].mean()), 2) if len(noise_df) else 0.0,
        },
    }

    return _sanitize_json(
        {
            "params": clustered["params"],
            "metrics": clustered["metrics"],
            "clusters": clustered["clusters"],
            "comparison": comparison,
            "site_multiplicity": {str(k): int(v) for k, v in sorted(multiplicity.items())},
            "containers": _df_to_records(df.sort_values(["cluster_id", "hotspot_score"], ascending=[True, False])),
        }
    )


@app.get("/api/model-analysis")
def get_model_analysis() -> dict[str, Any]:
    audit = APP_STATE["audit"]
    ma = APP_STATE["model_analysis"]
    df: pd.DataFrame = APP_STATE["containers_df"]

    robustness = {
        "corrected": {
            "fill_rows": audit["corrected"]["total_fill_rows_clean"],
            "collection_events": audit["corrected"]["total_recs_rows"],
            "avg_dist_stats": audit["corrected"]["avg_dist_stats"],
            "spearman_stats": audit["corrected"]["spearman_stats"],
            "spearman_negative_count": audit["corrected"]["spearman_negative_count"],
            "unlogged_drops_ge_30pp": audit["corrected"]["unlogged_drops_ge_30pp"],
            "unlogged_drop_rate_pct": round(
                100.0
                * audit["corrected"]["unlogged_drops_ge_30pp"]
                / max(1, audit["corrected"]["total_rec0_transitions"]),
                2,
            ),
            "oob_end_pointers": audit["corrected"]["oob_end_pointer_count"],
            "prefix_truncated_containers": audit["corrected"]["prefix_truncated_containers"],
            "cidx_non_monotonic": audit["corrected"]["cidx_non_monotonic_transitions"],
            "cidx_gaps": audit["corrected"]["cidx_gaps"],
        },
        "uncorrected": {
            "fill_rows": audit["uncorrected"]["total_fill_rows_clean"],
            "collection_events": audit["uncorrected"]["total_recs_rows"],
            "avg_dist_stats": audit["uncorrected"]["avg_dist_stats"],
            "spearman_stats": audit["uncorrected"]["spearman_stats"],
            "spearman_negative_count": audit["uncorrected"]["spearman_negative_count"],
            "unlogged_drops_ge_30pp": audit["uncorrected"]["unlogged_drops_ge_30pp"],
            "unlogged_drop_rate_pct": round(
                100.0
                * audit["uncorrected"]["unlogged_drops_ge_30pp"]
                / max(1, audit["uncorrected"]["total_rec0_transitions"]),
                2,
            ),
            "oob_end_pointers": audit["uncorrected"]["oob_end_pointer_count"],
            "prefix_truncated_containers": 0,
            "cidx_non_monotonic": audit["uncorrected"]["cidx_non_monotonic_transitions"],
            "cidx_gaps": audit["uncorrected"]["cidx_gaps"],
        },
        "avg_dist_distribution": APP_STATE["temporal"]["avg_dist_distribution"],
        "spearman_distribution": APP_STATE["temporal"]["spearman_distribution"],
    }

    # Top container-level Corrected vs UnCorrected shift examples
    df_delta = df.assign(abs_col_delta=df["collection_delta"].abs()).sort_values(
        "abs_col_delta", ascending=False
    )
    delta_examples = _df_to_records(
        df_delta.head(15)[
            [
                "container_id",
                "waste_type",
                "total_collections_corrected",
                "total_collections_uncorrected",
                "collection_delta",
                "avg_dist_corrected",
                "avg_dist_uncorrected",
                "spearman_corrected",
                "spearman_uncorrected",
                "is_prefix_truncated",
            ]
        ]
    )

    return _sanitize_json(
        {
            **ma,
            "robustness": robustness,
            "collection_shift_examples": delta_examples,
            "cleaning_decisions": audit["cleaning_decisions"],
            "hotspot_weights": audit["hotspot_tier_thresholds"],
        }
    )
