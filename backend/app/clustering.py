from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd
from scipy.spatial import ConvexHull
from sklearn.cluster import DBSCAN
from sklearn.metrics import (
    calinski_harabasz_score,
    davies_bouldin_score,
    silhouette_score,
)
from sklearn.neighbors import NearestNeighbors

from .config import (
    DEFAULT_EPS_METERS,
    DEFAULT_MIN_SAMPLES,
    EARTH_RADIUS_METERS,
    EPS_GRID_METERS,
    MIN_SAMPLES_GRID,
)


def _haversine_meters(lat1: float, lon1: float, lat2: np.ndarray, lon2: np.ndarray) -> np.ndarray:
    """Compute exact Haversine distance in meters between one point and an array of points."""
    phi1 = math.radians(lat1)
    lam1 = math.radians(lon1)
    phi2 = np.radians(lat2)
    lam2 = np.radians(lon2)
    dphi = phi2 - phi1
    dlam = lam2 - lam1
    a = np.sin(dphi / 2.0) ** 2 + math.cos(phi1) * np.cos(phi2) * np.sin(dlam / 2.0) ** 2
    return 2.0 * EARTH_RADIUS_METERS * np.arcsin(np.minimum(1.0, np.sqrt(a)))


def _project_km(lats: np.ndarray, lons: np.ndarray) -> np.ndarray:
    """Equirectangular local km projection for Euclidean cluster validity indices."""
    lat0 = float(np.mean(lats))
    lon0 = float(np.mean(lons))
    x = (lons - lon0) * 111.320 * math.cos(math.radians(lat0))
    y = (lats - lat0) * 110.574
    return np.column_stack([x, y])


def _cluster_hull(lats: np.ndarray, lons: np.ndarray) -> list[list[float]]:
    """Return closed [lat, lon] polygon coordinates for a cluster boundary."""
    pts = np.unique(np.column_stack([lats, lons]), axis=0)
    if len(pts) == 0:
        return []
    if len(pts) == 1:
        lat, lon = float(pts[0, 0]), float(pts[0, 1])
        d = 0.0008
        return [[lat - d, lon - d], [lat + d, lon - d], [lat + d, lon + d], [lat - d, lon + d]]
    if len(pts) == 2:
        p1, p2 = pts[0], pts[1]
        d = 0.0005
        return [
            [float(p1[0] - d), float(p1[1] - d)],
            [float(p2[0] - d), float(p2[1] + d)],
            [float(p2[0] + d), float(p2[1] + d)],
            [float(p1[0] + d), float(p1[1] - d)],
        ]
    try:
        hull = ConvexHull(pts)
        return [[float(pts[v, 0]), float(pts[v, 1])] for v in hull.vertices]
    except Exception:
        return [[float(p[0]), float(p[1])] for p in pts]


def _evaluate_clustering(rad_coords: np.ndarray, raw_coords: np.ndarray, labels: np.ndarray) -> dict[str, Any]:
    """Compute cluster count, noise count, and internal validity scores on clustered points."""
    unique_labels = sorted(int(c) for c in set(labels) if c != -1)
    n_clusters = len(unique_labels)
    noise_mask = labels == -1
    n_noise = int(noise_mask.sum())
    n_total = len(labels)
    non_noise_mask = ~noise_mask

    sil: float | None = None
    dbi: float | None = None
    chi: float | None = None

    if n_clusters >= 2 and int(non_noise_mask.sum()) > n_clusters:
        sil = round(
            float(silhouette_score(rad_coords[non_noise_mask], labels[non_noise_mask], metric="haversine")),
            4,
        )
        proj = _project_km(raw_coords[non_noise_mask, 0], raw_coords[non_noise_mask, 1])
        dbi = round(float(davies_bouldin_score(proj, labels[non_noise_mask])), 4)
        chi = round(float(calinski_harabasz_score(proj, labels[non_noise_mask])), 2)

    return {
        "n_clusters": n_clusters,
        "n_noise": n_noise,
        "noise_pct": round(100.0 * n_noise / max(1, n_total), 2),
        "clustered_count": int(non_noise_mask.sum()),
        "silhouette_score": sil,
        "davies_bouldin_score": dbi,
        "calinski_harabasz_score": chi,
    }


def run_dbscan_clustering(
    containers_df: pd.DataFrame,
    eps_meters: float = DEFAULT_EPS_METERS,
    min_samples: int = DEFAULT_MIN_SAMPLES,
    mode: str = "site_deduplicated",
) -> dict[str, Any]:
    """
    Execute Haversine DBSCAN clustering.
    - 'site_deduplicated' (default): clusters the 244 unique (latitude, longitude) stations
      first so co-located containers do not artificially inflate local density, then maps
      cluster IDs back to all 484 individual containers.
    - 'naive_container': clusters all 484 container rows directly (for methodological comparison).
    """
    df = containers_df.copy()
    eps_rad = float(eps_meters) / EARTH_RADIUS_METERS

    sites_df = (
        df.groupby("site_id", as_index=False)
        .agg(
            latitude=("latitude", "first"),
            longitude=("longitude", "first"),
            container_count=("container_id", "count"),
            mean_fill=("mean_fill", "mean"),
            mean_hotspot_score=("hotspot_score", "mean"),
            max_hotspot_score=("hotspot_score", "max"),
            total_capacity=("capacity_liters", "sum"),
        )
        .sort_values("site_id")
        .reset_index(drop=True)
    )

    site_raw_coords = sites_df[["latitude", "longitude"]].to_numpy()
    site_rad_coords = np.radians(site_raw_coords)
    cont_raw_coords = df[["latitude", "longitude"]].to_numpy()
    cont_rad_coords = np.radians(cont_raw_coords)

    if mode == "naive_container":
        cont_labels = DBSCAN(eps=eps_rad, min_samples=min_samples, metric="haversine").fit_predict(
            cont_rad_coords
        )
        df["raw_cluster_id"] = cont_labels
        # Map site cluster via mode/first label for site summaries
        site_label_map = df.groupby("site_id")["raw_cluster_id"].first().to_dict()
        sites_df["raw_cluster_id"] = sites_df["site_id"].map(site_label_map)
        metrics = _evaluate_clustering(cont_rad_coords, cont_raw_coords, cont_labels)
    else:
        site_labels = DBSCAN(eps=eps_rad, min_samples=min_samples, metric="haversine").fit_predict(
            site_rad_coords
        )
        sites_df["raw_cluster_id"] = site_labels
        site_label_map = dict(zip(sites_df["site_id"], site_labels))
        df["raw_cluster_id"] = df["site_id"].map(site_label_map)
        metrics = _evaluate_clustering(site_rad_coords, site_raw_coords, site_labels)

    # Relabel non-noise clusters deterministically ordered by descending mean_hotspot_score (0..K-1)
    cluster_order = (
        df[df["raw_cluster_id"] != -1]
        .groupby("raw_cluster_id")["hotspot_score"]
        .mean()
        .sort_values(ascending=False)
        .index.tolist()
    )
    relabel = {-1: -1}
    for new_id, old_id in enumerate(cluster_order):
        relabel[int(old_id)] = int(new_id)

    df["cluster_id"] = df["raw_cluster_id"].map(relabel).astype(int)
    sites_df["cluster_id"] = sites_df["raw_cluster_id"].map(relabel).astype(int)

    # Compute cluster summaries
    clusters_summary: list[dict[str, Any]] = []
    for cid in sorted(c for c in df["cluster_id"].unique() if c != -1):
        c_conts = df[df["cluster_id"] == cid]
        c_sites = sites_df[sites_df["cluster_id"] == cid]
        cen_lat = float(c_sites["latitude"].mean())
        cen_lon = float(c_sites["longitude"].mean())
        dists = _haversine_meters(
            cen_lat, cen_lon, c_sites["latitude"].to_numpy(), c_sites["longitude"].to_numpy()
        )
        radius_m = float(dists.max()) if len(dists) > 0 else 0.0
        hull = _cluster_hull(c_sites["latitude"].to_numpy(), c_sites["longitude"].to_numpy())

        paper_cnt = int((c_conts["waste_type"] == "Paper & Cardboard").sum())
        mixed_cnt = int((c_conts["waste_type"] == "Mixed Packaging").sum())
        critical_cnt = int((c_conts["hotspot_tier"] == "Critical").sum())
        high_cnt = int((c_conts["hotspot_tier"] == "High").sum())

        clusters_summary.append(
            {
                "cluster_id": int(cid),
                "label": f"Cluster {cid + 1}",
                "site_count": int(len(c_sites)),
                "container_count": int(len(c_conts)),
                "centroid_lat": round(cen_lat, 6),
                "centroid_lon": round(cen_lon, 6),
                "radius_m": round(radius_m, 1),
                "hull": hull,
                "mean_fill": round(float(c_conts["mean_fill"].mean()), 2),
                "mean_hotspot_score": round(float(c_conts["hotspot_score"].mean()), 2),
                "max_hotspot_score": round(float(c_conts["hotspot_score"].max()), 2),
                "pct_clamped_100": round(float(c_conts["pct_clamped_100"].mean()), 2),
                "avg_fill_rate_per_day": round(float(c_conts["avg_fill_rate_per_day"].mean()), 2),
                "total_capacity_liters": int(c_conts["capacity_liters"].sum()),
                "total_collections": int(c_conts["total_collections_corrected"].sum()),
                "paper_count": paper_cnt,
                "mixed_count": mixed_cnt,
                "critical_count": critical_cnt,
                "high_count": high_cnt,
                "dominant_waste_type": "Paper & Cardboard" if paper_cnt >= mixed_cnt else "Mixed Packaging",
            }
        )

    noise_conts = df[df["cluster_id"] == -1]
    noise_sites = sites_df[sites_df["cluster_id"] == -1]

    return {
        "params": {
            "eps_meters": float(eps_meters),
            "min_samples": int(min_samples),
            "mode": mode,
        },
        "metrics": {
            **metrics,
            "site_count_total": int(len(sites_df)),
            "container_count_total": int(len(df)),
            "noise_sites": int(len(noise_sites)),
            "noise_containers": int(len(noise_conts)),
            "noise_containers_pct": round(100.0 * len(noise_conts) / max(1, len(df)), 2),
            "noise_mean_hotspot_score": round(float(noise_conts["hotspot_score"].mean()), 2)
            if len(noise_conts) > 0
            else 0.0,
            "clustered_mean_hotspot_score": round(
                float(df[df["cluster_id"] != -1]["hotspot_score"].mean()), 2
            )
            if len(df[df["cluster_id"] != -1]) > 0
            else 0.0,
        },
        "clusters": clusters_summary,
        "containers": df.drop(columns=["raw_cluster_id"]),
        "sites": sites_df.drop(columns=["raw_cluster_id"]),
    }


def compute_model_analysis(containers_df: pd.DataFrame) -> dict[str, Any]:
    """
    Compute complete DBSCAN diagnostics:
    - K-distance elbow curves across the 244 unique sites (k = 2..6)
    - Parameter sensitivity sweep (eps x min_samples) for site-deduplicated DBSCAN
    - Direct comparison: Site-Deduplicated (244 sites) vs Naive Container-Level (484 rows)
    - Explainable Hotspot Score feature correlation & component statistics
    """
    sites_df = (
        containers_df.groupby("site_id", as_index=False)
        .agg(latitude=("latitude", "first"), longitude=("longitude", "first"))
        .sort_values("site_id")
        .reset_index(drop=True)
    )
    site_raw = sites_df[["latitude", "longitude"]].to_numpy()
    site_rad = np.radians(site_raw)

    cont_raw = containers_df[["latitude", "longitude"]].to_numpy()
    cont_rad = np.radians(cont_raw)

    # 1. K-distance curve on 244 unique sites (k = 2..6)
    nbrs = NearestNeighbors(n_neighbors=7, metric="haversine").fit(site_rad)
    dists, _ = nbrs.kneighbors(site_rad)
    dists_m = dists * EARTH_RADIUS_METERS

    k_distance_curves: dict[str, list[float]] = {}
    k_distance_summary: list[dict[str, Any]] = []
    for k in [2, 3, 4, 5, 6]:
        sorted_d = np.sort(dists_m[:, k])
        k_distance_curves[f"k={k}"] = [round(float(x), 1) for x in sorted_d]
        k_distance_summary.append(
            {
                "k": k,
                "min_m": round(float(sorted_d[0]), 1),
                "p25_m": round(float(np.percentile(sorted_d, 25)), 1),
                "median_m": round(float(np.median(sorted_d)), 1),
                "p75_m": round(float(np.percentile(sorted_d, 75)), 1),
                "p90_m": round(float(np.percentile(sorted_d, 90)), 1),
                "max_m": round(float(sorted_d[-1]), 1),
            }
        )

    # 2. Parameter sensitivity grid (Site-Deduplicated vs Naive Container-Level)
    sensitivity_grid: list[dict[str, Any]] = []
    for eps_m in EPS_GRID_METERS:
        eps_rad = eps_m / EARTH_RADIUS_METERS
        for ms in MIN_SAMPLES_GRID:
            s_labels = DBSCAN(eps=eps_rad, min_samples=ms, metric="haversine").fit_predict(site_rad)
            s_eval = _evaluate_clustering(site_rad, site_raw, s_labels)

            c_labels = DBSCAN(eps=eps_rad, min_samples=ms, metric="haversine").fit_predict(cont_rad)
            c_eval = _evaluate_clustering(cont_rad, cont_raw, c_labels)

            # Check how many single-site clusters naive container-level falsely creates
            c_df_tmp = pd.DataFrame({"site_id": containers_df["site_id"], "label": c_labels})
            single_site_spurious = 0
            for lbl in set(c_labels) - {-1}:
                if c_df_tmp[c_df_tmp["label"] == lbl]["site_id"].nunique() == 1:
                    single_site_spurious += 1

            sensitivity_grid.append(
                {
                    "eps_meters": eps_m,
                    "min_samples": ms,
                    "site_clusters": s_eval["n_clusters"],
                    "site_noise": s_eval["n_noise"],
                    "site_noise_pct": s_eval["noise_pct"],
                    "site_silhouette": s_eval["silhouette_score"],
                    "site_davies_bouldin": s_eval["davies_bouldin_score"],
                    "site_calinski_harabasz": s_eval["calinski_harabasz_score"],
                    "naive_clusters": c_eval["n_clusters"],
                    "naive_noise": c_eval["n_noise"],
                    "naive_noise_pct": c_eval["noise_pct"],
                    "naive_silhouette": c_eval["silhouette_score"],
                    "naive_single_site_clusters": single_site_spurious,
                }
            )

    # 3. Explainable Hotspot Score correlation diagnostics
    feature_cols = [
        ("pct_ge_80", "Overflow Exposure (>=80% Fill)"),
        ("pct_clamped_100", "Top-End Saturation (==100%)"),
        ("mean_fill", "Mean Fill Level (%)"),
        ("avg_fill_rate_per_day", "Fill Velocity (%/day)"),
        ("pct_collections_at_100", "Pre-Collection Overflow (%)"),
        ("collections_per_month", "Collection Frequency (/month)"),
        ("capacity_liters", "Container Capacity (L)"),
        ("data_quality_score", "Data Quality Score"),
    ]
    feature_diagnostics = []
    for col, label in feature_cols:
        s = containers_df[col].astype(float)
        pearson_r = float(s.corr(containers_df["hotspot_score"], method="pearson"))
        spearman_r = float(s.corr(containers_df["hotspot_score"], method="spearman"))
        feature_diagnostics.append(
            {
                "feature": col,
                "label": label,
                "mean": round(float(s.mean()), 2),
                "std": round(float(s.std()), 2),
                "p25": round(float(s.quantile(0.25)), 2),
                "median": round(float(s.median()), 2),
                "p75": round(float(s.quantile(0.75)), 2),
                "pearson_with_hotspot": round(pearson_r, 4),
                "spearman_with_hotspot": round(spearman_r, 4),
            }
        )

    # Hotspot component averages by tier
    tier_order = ["Critical", "High", "Moderate", "Low"]
    tier_component_breakdown = []
    for tier in tier_order:
        sub = containers_df[containers_df["hotspot_tier"] == tier]
        tier_component_breakdown.append(
            {
                "tier": tier,
                "count": int(len(sub)),
                "mean_hotspot_score": round(float(sub["hotspot_score"].mean()), 2),
                "overflow_exposure": round(float(sub["contrib_overflow_exposure"].mean()), 2),
                "mean_fill_intensity": round(float(sub["contrib_mean_fill_intensity"].mean()), 2),
                "fill_velocity": round(float(sub["contrib_fill_velocity"].mean()), 2),
                "pre_collection_overflow": round(float(sub["contrib_pre_collection_overflow"].mean()), 2),
                "collection_demand": round(float(sub["contrib_collection_demand"].mean()), 2),
            }
        )

    return {
        "k_distance_indices": list(range(1, len(site_raw) + 1)),
        "k_distance_curves": k_distance_curves,
        "k_distance_summary": k_distance_summary,
        "sensitivity_grid": sensitivity_grid,
        "eps_grid_meters": EPS_GRID_METERS,
        "min_samples_grid": MIN_SAMPLES_GRID,
        "feature_diagnostics": feature_diagnostics,
        "tier_component_breakdown": tier_component_breakdown,
    }
