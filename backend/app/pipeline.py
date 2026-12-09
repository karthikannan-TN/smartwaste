from __future__ import annotations

import json
import math
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from .config import (
    HOTSPOT_WEIGHTS,
    PROCESSED_DATA_DIR,
    RAW_DATA_DIR,
    WASTE_TYPE_LABELS,
)


def _robust_norm(series: pd.Series, upper_quantile: float = 0.95) -> pd.Series:
    """Normalize a non-negative Series to [0, 1] using lower=min and upper=quantile."""
    clean = series.fillna(0.0).astype(float)
    low = float(clean.min())
    high = float(clean.quantile(upper_quantile))
    if high <= low:
        return pd.Series(np.zeros(len(clean)), index=clean.index, dtype=float)
    return ((clean - low) / (high - low)).clip(0.0, 1.0)


def _max_flatline_run(values: np.ndarray) -> tuple[int, int]:
    """Return (max_run_length, count_of_runs_ge_50) for consecutive identical values."""
    if len(values) == 0:
        return 0, 0
    max_run = 1
    runs_ge_50 = 0
    current = 1
    for i in range(1, len(values)):
        if values[i] == values[i - 1]:
            current += 1
            if current > max_run:
                max_run = current
        else:
            if current >= 50:
                runs_ge_50 += 1
            current = 1
    if current >= 50:
        runs_ge_50 += 1
    return max_run, runs_ge_50


def _inspect_cidx_anomalies(cidx_series: pd.Series) -> tuple[int, int]:
    """Count non-monotonic transitions and gaps > 1 in non-null Cidx values."""
    vals = cidx_series.dropna().astype(int).to_numpy()
    if len(vals) < 2:
        return 0, 0
    diffs = np.diff(vals)
    non_monotonic = int((diffs < 0).sum())
    gaps = int((diffs > 1).sum())
    return non_monotonic, gaps


def _load_fill_df(path: Path) -> pd.DataFrame:
    """Load a container fill CSV safely without altering raw files."""
    df = pd.read_csv(path)
    df["Date"] = pd.to_datetime(df["Date"], format="%Y-%m-%d %H:%M:%S")
    df["Fill"] = df["Fill"].astype(int)
    df["Rec"] = df["Rec"].astype(int)
    return df


def _load_recs_df(path: Path) -> pd.DataFrame:
    """Load a container recs CSV safely without altering raw files."""
    df = pd.read_csv(path)
    df["Date"] = pd.to_datetime(df["Date"], format="mixed")
    df["End_Pointer"] = df["End_Pointer"].astype(int)
    return df


def _extract_cycle_metrics(
    fill_df: pd.DataFrame,
    recs_df: pd.DataFrame,
    max_cycle_gap_days: float = 30.0,
) -> dict[str, Any]:
    """
    Derive collection cycle metrics without grouping by Cidx.
    Uses Rec.cumsum() and bounds-checked End_Pointer slices (ep < len(fill_df)).
    """
    n_rows = len(fill_df)
    ep_arr = recs_df["End_Pointer"].to_numpy()
    oob_ep_count = int((ep_arr >= n_rows).sum())
    valid_eps = ep_arr[(ep_arr >= 0) & (ep_arr < n_rows)]

    # Pre-collection fill readings: row immediately preceding each in-bounds collection boundary > 0
    pre_fills: list[int] = []
    for ep in valid_eps:
        if ep > 0:
            pre_fills.append(int(fill_df["Fill"].iloc[ep - 1]))

    avg_fill_at_collection = float(np.mean(pre_fills)) if pre_fills else float("nan")
    pct_collections_at_100 = (
        float(np.mean([1.0 if f == 100 else 0.0 for f in pre_fills]))
        if pre_fills
        else 0.0
    )
    pct_collections_ge_80 = (
        float(np.mean([1.0 if f >= 80 else 0.0 for f in pre_fills]))
        if pre_fills
        else 0.0
    )

    # Derive cycle_id strictly via Rec cumulative sum (safe even when Cidx is unsorted/gapped)
    cycle_ids = fill_df["Rec"].cumsum().to_numpy()
    dates_arr = fill_df["Date"].to_numpy()
    fills = fill_df["Fill"].to_numpy()
    one_day = np.timedelta64(1, "D")

    cycle_rates: list[float] = []
    cycle_peaks: list[int] = []
    # Only consider completed cycles bounded by consecutive Rec == 1 events (1 <= cid)
    unique_cids = np.unique(cycle_ids)
    for cid in unique_cids:
        if cid == 0:
            continue
        mask = cycle_ids == cid
        idxs = np.flatnonzero(mask)
        if len(idxs) < 2:
            continue
        c_fills = fills[idxs]
        c_dates = dates_arr[idxs]
        dt_days = float((c_dates[-1] - c_dates[0]) / one_day)
        max_step_days = (
            float(np.diff(c_dates).max() / one_day)
            if len(c_dates) > 1
            else 0.0
        )
        cycle_peaks.append(int(c_fills.max()))
        # Only compute fill rate for cycles >= 6 hours without >30d telemetry blackout
        if dt_days >= 0.25 and max_step_days <= max_cycle_gap_days:
            net_gain = max(0.0, float(c_fills[-1] - c_fills[0]))
            # If container peaked earlier in cycle before noise/drop, measure peak accumulation
            peak_idx = int(np.argmax(c_fills))
            if c_fills[peak_idx] > c_fills[-1] and peak_idx > 0:
                dt_peak = float((c_dates[peak_idx] - c_dates[0]) / one_day)
                if dt_peak >= 0.25:
                    rate = max(0.0, float(c_fills[peak_idx] - c_fills[0])) / dt_peak
                else:
                    rate = net_gain / dt_days
            else:
                rate = net_gain / dt_days
            cycle_rates.append(min(rate, 200.0))

    # Collection inter-arrival intervals from recs timestamps
    rec_dates = recs_df["Date"].sort_values()
    if len(rec_dates) >= 2:
        rec_deltas_days = rec_dates.diff().dropna().dt.total_seconds().to_numpy() / 86400.0
        avg_interval = float(np.mean(rec_deltas_days))
        med_interval = float(np.median(rec_deltas_days))
        std_interval = float(np.std(rec_deltas_days))
        max_rec_gap = float(np.max(rec_deltas_days))
    else:
        avg_interval = float("nan")
        med_interval = float("nan")
        std_interval = float("nan")
        max_rec_gap = 0.0

    return {
        "oob_ep_count": oob_ep_count,
        "valid_rec_events": len(valid_eps),
        "avg_fill_at_collection": avg_fill_at_collection,
        "pct_collections_at_100": pct_collections_at_100,
        "pct_collections_ge_80": pct_collections_ge_80,
        "avg_fill_rate_per_day": float(np.mean(cycle_rates)) if cycle_rates else 0.0,
        "median_fill_rate_per_day": float(np.median(cycle_rates)) if cycle_rates else 0.0,
        "avg_cycle_peak_fill": float(np.mean(cycle_peaks)) if cycle_peaks else float("nan"),
        "max_cycle_peak_fill": int(np.max(cycle_peaks)) if cycle_peaks else int(fills.max()),
        "avg_collection_interval_days": avg_interval,
        "median_collection_interval_days": med_interval,
        "std_collection_interval_days": std_interval,
        "max_collection_gap_days": max_rec_gap,
    }


def _clean_fill_duplicates(fill_df: pd.DataFrame) -> tuple[pd.DataFrame, int]:
    """
    Resolve exact duplicate timestamps after cycle boundaries have been analyzed.
    Retains the latest reading at a duplicate timestamp and returns count removed.
    """
    dup_mask = fill_df.duplicated(subset=["Date"], keep="last")
    dup_count = int(dup_mask.sum())
    if dup_count > 0:
        return fill_df.loc[~dup_mask].reset_index(drop=True), dup_count
    return fill_df, 0


def run_preprocessing_pipeline(
    raw_dir: Path = RAW_DATA_DIR,
    processed_dir: Path = PROCESSED_DATA_DIR,
) -> dict[str, Any]:
    """
    Execute the complete SmartWaste AI data preprocessing, cleaning, feature engineering,
    temporal aggregation, and robustness audit pipeline on the raw Deliver_data dataset.
    Writes processed artifacts to data/processed/ without touching data/raw/.
    """
    processed_dir.mkdir(parents=True, exist_ok=True)

    # 1. Load master IDs and INFO.csv metadata
    ids_df = pd.read_csv(raw_dir / "ids.csv")
    master_ids = sorted(ids_df["Ids"].astype(int).tolist())

    info_df = pd.read_csv(raw_dir / "INFO.csv")
    info_df["container_id"] = info_df["ID"].astype(float).astype(int)
    info_df["capacity_liters"] = info_df["Capacity"].astype(float).astype(int)
    info_df["waste_type_pt"] = info_df["WasteType"].astype(str).str.strip()
    info_df["waste_type"] = info_df["waste_type_pt"].map(WASTE_TYPE_LABELS).fillna(info_df["waste_type_pt"])
    info_df["latitude"] = info_df["Latitude"].astype(float)
    info_df["longitude"] = info_df["Longitude"].astype(float)

    # Map the 244 unique geographical coordinates to deterministic site IDs
    unique_coords = (
        info_df[["latitude", "longitude"]]
        .drop_duplicates()
        .sort_values(["latitude", "longitude"])
        .reset_index(drop=True)
    )
    unique_coords["site_id"] = [f"SITE_{i + 1:03d}" for i in range(len(unique_coords))]
    info_df = info_df.merge(unique_coords, on=["latitude", "longitude"], how="left")

    site_counts = info_df.groupby("site_id")["container_id"].count().to_dict()
    site_members = (
        info_df.groupby("site_id")["container_id"]
        .apply(lambda s: sorted(s.astype(int).tolist()))
        .to_dict()
    )
    info_map = info_df.set_index("container_id").to_dict(orient="index")

    # Audit counters
    audit: dict[str, Any] = {
        "total_raw_files": len(list(raw_dir.iterdir())),
        "total_containers": len(master_ids),
        "unique_sites": len(unique_coords),
        "co_located_sites": int(sum(1 for c in site_counts.values() if c > 1)),
        "solo_sites": int(sum(1 for c in site_counts.values() if c == 1)),
        "triple_sites": int(sum(1 for c in site_counts.values() if c == 3)),
        "corrected": {
            "total_fill_rows_raw": 0,
            "total_fill_rows_clean": 0,
            "total_recs_rows": 0,
            "duplicate_timestamps_resolved": 0,
            "duplicate_timestamp_details": [],
            "oob_end_pointer_count": 0,
            "cidx_non_monotonic_transitions": 0,
            "cidx_non_monotonic_containers": 0,
            "cidx_gaps": 0,
            "null_cidx_rows": 0,
            "null_max_min_mean_rows": 0,
            "null_trailing_max_min_rows": 0,
            "null_trailing_max_min_containers": 0,
            "null_recs_metrics_rows": 0,
            "no_missing_recs_metrics_containers": [],
            "gaps_gt_7d": 0,
            "gaps_gt_30d": 0,
            "flatline_runs_ge_50": 0,
            "max_flatline_run": 0,
            "max_flatline_cid": None,
            "unlogged_drops_ge_30pp": 0,
            "total_rec0_transitions": 0,
            "prefix_truncated_containers": 0,
            "prefix_truncated_rows_dropped": 0,
            "starts_with_rec1_count": 0,
        },
        "uncorrected": {
            "total_fill_rows_raw": 0,
            "total_fill_rows_clean": 0,
            "total_recs_rows": 0,
            "duplicate_timestamps_resolved": 0,
            "oob_end_pointer_count": 0,
            "cidx_non_monotonic_transitions": 0,
            "cidx_gaps": 0,
            "null_cidx_rows": 0,
            "null_max_min_mean_rows": 0,
            "null_recs_metrics_rows": 0,
            "gaps_gt_7d": 0,
            "gaps_gt_30d": 0,
            "flatline_runs_ge_50": 0,
            "unlogged_drops_ge_30pp": 0,
            "total_rec0_transitions": 0,
            "starts_with_rec1_count": 0,
        },
    }

    fill_hist_corr = np.zeros(101, dtype=np.int64)
    fill_hist_uncorr = np.zeros(101, dtype=np.int64)

    # Monthly, Day x Hour, DayOfWeek accumulators
    monthly_chunks: list[pd.DataFrame] = []
    monthly_uncorr_chunks: list[pd.DataFrame] = []
    dow_hour_chunks: list[pd.DataFrame] = []
    recs_monthly_corr_chunks: list[pd.DataFrame] = []
    recs_monthly_uncorr_chunks: list[pd.DataFrame] = []
    recs_dow_corr = np.zeros(7, dtype=np.int64)
    recs_hour_corr = np.zeros(24, dtype=np.int64)

    avg_dist_corr_all: list[float] = []
    avg_dist_uncorr_all: list[float] = []
    spearman_corr_all: list[float] = []
    spearman_uncorr_all: list[float] = []
    rec_intervals_corr_all: list[float] = []
    rec_intervals_uncorr_all: list[float] = []

    container_rows: list[dict[str, Any]] = []

    for cid in master_ids:
        meta = info_map[cid]
        fc_path = raw_dir / f"Container_{cid}_fill_Corrected_with_metrics.csv"
        fu_path = raw_dir / f"Container_{cid}_fill_UnCorrected_with_metrics_.csv"
        rc_path = raw_dir / f"Container_{cid}_recs_Corrected_with_metrics.csv"
        ru_path = raw_dir / f"Container_{cid}_recs_UnCorrected_with_metrics_.csv"

        fc_raw = _load_fill_df(fc_path)
        fu_raw = _load_fill_df(fu_path)
        rc_df = _load_recs_df(rc_path)
        ru_df = _load_recs_df(ru_path)

        # Prefix truncation audit (Corrected vs UnCorrected)
        if len(fc_raw) < len(fu_raw):
            audit["corrected"]["prefix_truncated_containers"] += 1
            audit["corrected"]["prefix_truncated_rows_dropped"] += int(len(fu_raw) - len(fc_raw))

        # Raw row & null audits
        audit["corrected"]["total_fill_rows_raw"] += len(fc_raw)
        audit["uncorrected"]["total_fill_rows_raw"] += len(fu_raw)
        audit["corrected"]["total_recs_rows"] += len(rc_df)
        audit["uncorrected"]["total_recs_rows"] += len(ru_df)

        cidx_nm_c, cidx_gap_c = _inspect_cidx_anomalies(fc_raw["Cidx"])
        cidx_nm_u, cidx_gap_u = _inspect_cidx_anomalies(fu_raw["Cidx"])
        audit["corrected"]["cidx_non_monotonic_transitions"] += cidx_nm_c
        if cidx_nm_c > 0:
            audit["corrected"]["cidx_non_monotonic_containers"] += 1
        audit["corrected"]["cidx_gaps"] += cidx_gap_c
        audit["uncorrected"]["cidx_non_monotonic_transitions"] += cidx_nm_u
        audit["uncorrected"]["cidx_gaps"] += cidx_gap_u

        audit["corrected"]["null_cidx_rows"] += int(fc_raw["Cidx"].isna().sum())
        audit["corrected"]["null_max_min_mean_rows"] += int(fc_raw["Max"].isna().sum())
        trailing_null_c = int((fc_raw["Cidx"].notna() & fc_raw["Max"].isna()).sum())
        if trailing_null_c > 0:
            audit["corrected"]["null_trailing_max_min_rows"] += trailing_null_c
            audit["corrected"]["null_trailing_max_min_containers"] += 1

        audit["uncorrected"]["null_cidx_rows"] += int(fu_raw["Cidx"].isna().sum())
        audit["uncorrected"]["null_max_min_mean_rows"] += int(fu_raw["Max"].isna().sum())

        rc_null = int(rc_df["Avg_Dist"].isna().sum())
        ru_null = int(ru_df["Avg_Dist"].isna().sum())
        audit["corrected"]["null_recs_metrics_rows"] += rc_null
        audit["uncorrected"]["null_recs_metrics_rows"] += ru_null
        if rc_null == 0:
            audit["corrected"]["no_missing_recs_metrics_containers"].append(cid)

        if len(rc_df) > 0 and int(rc_df["End_Pointer"].iloc[0]) == 0:
            audit["corrected"]["starts_with_rec1_count"] += 1
        if len(ru_df) > 0 and int(ru_df["End_Pointer"].iloc[0]) == 0:
            audit["uncorrected"]["starts_with_rec1_count"] += 1

        # Cycle metrics computed BEFORE dropping duplicates so raw End_Pointer indices match 1:1
        cm_corr = _extract_cycle_metrics(fc_raw, rc_df)
        cm_uncorr = _extract_cycle_metrics(fu_raw, ru_df)
        audit["corrected"]["oob_end_pointer_count"] += cm_corr["oob_ep_count"]
        audit["uncorrected"]["oob_end_pointer_count"] += cm_uncorr["oob_ep_count"]

        # Record duplicate timestamp conflicts before resolving
        dup_dates_c = fc_raw[fc_raw.duplicated(subset=["Date"], keep=False)]
        if not dup_dates_c.empty:
            for ts_val, grp in dup_dates_c.groupby("Date"):
                audit["corrected"]["duplicate_timestamp_details"].append(
                    {
                        "container_id": cid,
                        "timestamp": ts_val.strftime("%Y-%m-%d %H:%M:%S"),
                        "values": grp["Fill"].astype(int).tolist(),
                    }
                )

        fc_clean, dups_c = _clean_fill_duplicates(fc_raw)
        fu_clean, dups_u = _clean_fill_duplicates(fu_raw)
        audit["corrected"]["duplicate_timestamps_resolved"] += dups_c
        audit["uncorrected"]["duplicate_timestamps_resolved"] += dups_u
        audit["corrected"]["total_fill_rows_clean"] += len(fc_clean)
        audit["uncorrected"]["total_fill_rows_clean"] += len(fu_clean)

        # Histograms of Fill 0..100
        fc_vals = fc_clean["Fill"].to_numpy()
        fu_vals = fu_clean["Fill"].to_numpy()
        fill_hist_corr += np.bincount(fc_vals, minlength=101)
        fill_hist_uncorr += np.bincount(fu_vals, minlength=101)

        # Gaps, flatlines, unlogged drops (Corrected)
        dt_days_c = fc_clean["Date"].diff().dt.total_seconds().dropna().to_numpy() / 86400.0
        gaps_7d_c = int((dt_days_c > 7.0).sum())
        gaps_30d_c = int((dt_days_c > 30.0).sum())
        max_gap_c = float(dt_days_c.max()) if len(dt_days_c) > 0 else 0.0
        median_dt_hours_c = float(np.median(dt_days_c) * 24.0) if len(dt_days_c) > 0 else 0.0

        audit["corrected"]["gaps_gt_7d"] += gaps_7d_c
        audit["corrected"]["gaps_gt_30d"] += gaps_30d_c

        dt_days_u = fu_clean["Date"].diff().dt.total_seconds().dropna().to_numpy() / 86400.0
        audit["uncorrected"]["gaps_gt_7d"] += int((dt_days_u > 7.0).sum())
        audit["uncorrected"]["gaps_gt_30d"] += int((dt_days_u > 30.0).sum())

        max_flat_c, flat_50_c = _max_flatline_run(fc_vals)
        _, flat_50_u = _max_flatline_run(fu_vals)
        audit["corrected"]["flatline_runs_ge_50"] += flat_50_c
        audit["uncorrected"]["flatline_runs_ge_50"] += flat_50_u
        if max_flat_c > audit["corrected"]["max_flatline_run"]:
            audit["corrected"]["max_flatline_run"] = max_flat_c
            audit["corrected"]["max_flatline_cid"] = cid

        # Unlogged drops >=30 percentage points while Rec == 0
        fill_diff_c = np.diff(fc_vals)
        rec_next_c = fc_clean["Rec"].to_numpy()[1:]
        rec0_c = int((rec_next_c == 0).sum())
        drops_c = int(((fill_diff_c <= -30) & (rec_next_c == 0)).sum())
        audit["corrected"]["total_rec0_transitions"] += rec0_c
        audit["corrected"]["unlogged_drops_ge_30pp"] += drops_c

        fill_diff_u = np.diff(fu_vals)
        rec_next_u = fu_clean["Rec"].to_numpy()[1:]
        rec0_u = int((rec_next_u == 0).sum())
        drops_u = int(((fill_diff_u <= -30) & (rec_next_u == 0)).sum())
        audit["uncorrected"]["total_rec0_transitions"] += rec0_u
        audit["uncorrected"]["unlogged_drops_ge_30pp"] += drops_u

        # Span & cadence
        start_dt = fc_clean["Date"].iloc[0]
        end_dt = fc_clean["Date"].iloc[-1]
        span_days = max(0.01, (end_dt - start_dt).total_seconds() / 86400.0)
        readings_per_day = float(len(fc_clean) / span_days)
        collections_per_month = float(len(rc_df) / (span_days / 30.4375))

        # Quality metrics from recs
        ad_c = rc_df["Avg_Dist"].dropna().to_numpy()
        sp_c = rc_df["Spearman"].dropna().to_numpy()
        ad_u = ru_df["Avg_Dist"].dropna().to_numpy()
        sp_u = ru_df["Spearman"].dropna().to_numpy()

        avg_dist_corr_all.extend(ad_c.tolist())
        spearman_corr_all.extend(sp_c.tolist())
        avg_dist_uncorr_all.extend(ad_u.tolist())
        spearman_uncorr_all.extend(sp_u.tolist())

        if len(rc_df) >= 2:
            rec_intervals_corr_all.extend(
                (rc_df["Date"].sort_values().diff().dropna().dt.total_seconds() / 86400.0).tolist()
            )
        if len(ru_df) >= 2:
            rec_intervals_uncorr_all.extend(
                (ru_df["Date"].sort_values().diff().dropna().dt.total_seconds() / 86400.0).tolist()
            )

        # Temporal aggregation chunks (Corrected + UnCorrected)
        fc_tmp = pd.DataFrame(
            {
                "ym": fc_clean["Date"].dt.strftime("%Y-%m"),
                "dow": fc_clean["Date"].dt.dayofweek,
                "hour": fc_clean["Date"].dt.hour,
                "waste_type": meta["waste_type"],
                "fill": fc_vals,
                "clamped": (fc_vals == 100).astype(int),
                "ge80": (fc_vals >= 80).astype(int),
                "rec": fc_clean["Rec"].to_numpy(),
            }
        )
        monthly_chunks.append(
            fc_tmp.groupby(["ym", "waste_type"], as_index=False).agg(
                fill_sum=("fill", "sum"),
                fill_count=("fill", "count"),
                clamped_sum=("clamped", "sum"),
                ge80_sum=("ge80", "sum"),
                rec_sum=("rec", "sum"),
            )
        )
        dow_hour_chunks.append(
            fc_tmp.groupby(["dow", "hour"], as_index=False).agg(
                fill_sum=("fill", "sum"),
                fill_count=("fill", "count"),
                clamped_sum=("clamped", "sum"),
                rec_sum=("rec", "sum"),
            )
        )

        fu_tmp = pd.DataFrame(
            {
                "ym": fu_clean["Date"].dt.strftime("%Y-%m"),
                "fill": fu_vals,
                "clamped": (fu_vals == 100).astype(int),
                "rec": fu_clean["Rec"].to_numpy(),
            }
        )
        monthly_uncorr_chunks.append(
            fu_tmp.groupby("ym", as_index=False).agg(
                fill_sum=("fill", "sum"),
                fill_count=("fill", "count"),
                clamped_sum=("clamped", "sum"),
                rec_sum=("rec", "sum"),
            )
        )

        if not rc_df.empty:
            rc_ym = rc_df["Date"].dt.strftime("%Y-%m")
            recs_monthly_corr_chunks.append(
                pd.DataFrame({"ym": rc_ym, "waste_type": meta["waste_type"], "n": 1})
                .groupby(["ym", "waste_type"], as_index=False)["n"]
                .sum()
            )
            np.add.at(recs_dow_corr, rc_df["Date"].dt.dayofweek.to_numpy(), 1)
            np.add.at(recs_hour_corr, rc_df["Date"].dt.hour.to_numpy(), 1)

        if not ru_df.empty:
            ru_ym = ru_df["Date"].dt.strftime("%Y-%m")
            recs_monthly_uncorr_chunks.append(
                pd.DataFrame({"ym": ru_ym, "n": 1})
                .groupby("ym", as_index=False)["n"]
                .sum()
            )

        # Container-level engineered feature vector
        pct_clamped = float((fc_vals == 100).mean())
        pct_ge_80 = float((fc_vals >= 80).mean())
        mean_fill = float(np.mean(fc_vals))
        median_fill = float(np.median(fc_vals))
        p90_fill = float(np.percentile(fc_vals, 90))
        std_fill = float(np.std(fc_vals))
        unlogged_drop_rate = float(drops_c / rec0_c) if rec0_c > 0 else 0.0
        unlogged_drop_rate_u = float(drops_u / rec0_u) if rec0_u > 0 else 0.0
        avg_dist_mean_c = float(np.mean(ad_c)) if len(ad_c) > 0 else float("nan")
        spearman_mean_c = float(np.mean(sp_c)) if len(sp_c) > 0 else float("nan")
        avg_dist_mean_u = float(np.mean(ad_u)) if len(ad_u) > 0 else float("nan")
        spearman_mean_u = float(np.mean(sp_u)) if len(sp_u) > 0 else float("nan")

        # Data quality transparency score (0-100)
        q_dist = avg_dist_mean_c if not math.isnan(avg_dist_mean_c) else 50.0
        q_spear = ((spearman_mean_c + 100.0) / 2.0) if not math.isnan(spearman_mean_c) else 50.0
        q_drop = max(0.0, 100.0 * (1.0 - min(1.0, unlogged_drop_rate * 4.0)))
        q_gap = max(0.0, 100.0 - gaps_30d_c * 15.0 - gaps_7d_c * 2.0)
        data_quality_score = float(0.35 * q_dist + 0.35 * q_spear + 0.20 * q_drop + 0.10 * q_gap)

        co_partners = [x for x in site_members[meta["site_id"]] if x != cid]
        daily_liters = meta["capacity_liters"] * (cm_corr["avg_fill_rate_per_day"] / 100.0)

        container_rows.append(
            {
                "container_id": cid,
                "site_id": meta["site_id"],
                "site_container_count": site_counts[meta["site_id"]],
                "co_located_ids": ",".join(str(x) for x in co_partners),
                "latitude": meta["latitude"],
                "longitude": meta["longitude"],
                "capacity_liters": meta["capacity_liters"],
                "waste_type": meta["waste_type"],
                "waste_type_pt": meta["waste_type_pt"],
                "start_date": start_dt.strftime("%Y-%m-%d %H:%M:%S"),
                "end_date": end_dt.strftime("%Y-%m-%d %H:%M:%S"),
                "span_days": round(span_days, 2),
                "fill_rows_corrected": len(fc_clean),
                "fill_rows_uncorrected": len(fu_clean),
                "is_prefix_truncated": len(fc_raw) < len(fu_raw),
                "readings_per_day": round(readings_per_day, 3),
                "median_sampling_hours": round(median_dt_hours_c, 2),
                "mean_fill": round(mean_fill, 2),
                "median_fill": round(median_fill, 2),
                "p90_fill": round(p90_fill, 2),
                "std_fill": round(std_fill, 2),
                "pct_clamped_100": round(pct_clamped * 100.0, 2),
                "pct_ge_80": round(pct_ge_80 * 100.0, 2),
                "avg_fill_rate_per_day": round(cm_corr["avg_fill_rate_per_day"], 2),
                "median_fill_rate_per_day": round(cm_corr["median_fill_rate_per_day"], 2),
                "estimated_daily_liters": round(daily_liters, 1),
                "avg_cycle_peak_fill": round(cm_corr["avg_cycle_peak_fill"], 2)
                if not math.isnan(cm_corr["avg_cycle_peak_fill"])
                else round(mean_fill, 2),
                "total_collections_corrected": len(rc_df),
                "total_collections_uncorrected": len(ru_df),
                "collection_delta": len(rc_df) - len(ru_df),
                "collections_per_month": round(collections_per_month, 2),
                "avg_collection_interval_days": round(cm_corr["avg_collection_interval_days"], 2)
                if not math.isnan(cm_corr["avg_collection_interval_days"])
                else None,
                "median_collection_interval_days": round(cm_corr["median_collection_interval_days"], 2)
                if not math.isnan(cm_corr["median_collection_interval_days"])
                else None,
                "avg_fill_at_collection": round(cm_corr["avg_fill_at_collection"], 2)
                if not math.isnan(cm_corr["avg_fill_at_collection"])
                else None,
                "pct_collections_at_100": round(cm_corr["pct_collections_at_100"] * 100.0, 2),
                "pct_collections_ge_80": round(cm_corr["pct_collections_ge_80"] * 100.0, 2),
                "avg_dist_corrected": round(avg_dist_mean_c, 2)
                if not math.isnan(avg_dist_mean_c)
                else None,
                "spearman_corrected": round(spearman_mean_c, 2)
                if not math.isnan(spearman_mean_c)
                else None,
                "avg_dist_uncorrected": round(avg_dist_mean_u, 2)
                if not math.isnan(avg_dist_mean_u)
                else None,
                "spearman_uncorrected": round(spearman_mean_u, 2)
                if not math.isnan(spearman_mean_u)
                else None,
                "unlogged_drop_rate_corrected": round(unlogged_drop_rate * 100.0, 2),
                "unlogged_drop_rate_uncorrected": round(unlogged_drop_rate_u * 100.0, 2),
                "gaps_gt_7d": gaps_7d_c,
                "gaps_gt_30d": gaps_30d_c,
                "max_gap_days": round(max_gap_c, 2),
                "max_flatline_run": max_flat_c,
                "oob_end_pointer": cm_corr["oob_ep_count"],
                "cidx_non_monotonic": cidx_nm_c,
                "cidx_gaps": cidx_gap_c,
                "duplicate_timestamps": dups_c,
                "data_quality_score": round(data_quality_score, 2),
            }
        )

    containers_df = pd.DataFrame(container_rows)

    # 2. Compute Explainable Hotspot Score (0-100) across all 484 containers
    f_overflow = (containers_df["pct_ge_80"] / 100.0).clip(0.0, 1.0)
    f_mean = (containers_df["mean_fill"] / 100.0).clip(0.0, 1.0)
    f_velocity = _robust_norm(containers_df["avg_fill_rate_per_day"], 0.95)
    f_pre_col = (containers_df["pct_collections_at_100"] / 100.0).clip(0.0, 1.0)
    f_demand = _robust_norm(containers_df["collections_per_month"], 0.95)

    c_overflow = 100.0 * HOTSPOT_WEIGHTS["overflow_exposure"] * f_overflow
    c_mean = 100.0 * HOTSPOT_WEIGHTS["mean_fill_intensity"] * f_mean
    c_velocity = 100.0 * HOTSPOT_WEIGHTS["fill_velocity"] * f_velocity
    c_pre_col = 100.0 * HOTSPOT_WEIGHTS["pre_collection_overflow"] * f_pre_col
    c_demand = 100.0 * HOTSPOT_WEIGHTS["collection_demand"] * f_demand

    containers_df["contrib_overflow_exposure"] = c_overflow.round(2)
    containers_df["contrib_mean_fill_intensity"] = c_mean.round(2)
    containers_df["contrib_fill_velocity"] = c_velocity.round(2)
    containers_df["contrib_pre_collection_overflow"] = c_pre_col.round(2)
    containers_df["contrib_collection_demand"] = c_demand.round(2)

    containers_df["hotspot_score"] = (
        c_overflow + c_mean + c_velocity + c_pre_col + c_demand
    ).round(2)

    # Quantile-informed / meaningful operational tiers based on score distribution
    q85 = float(containers_df["hotspot_score"].quantile(0.85))
    q60 = float(containers_df["hotspot_score"].quantile(0.60))
    q30 = float(containers_df["hotspot_score"].quantile(0.30))

    def _assign_tier(score: float) -> str:
        if score >= q85:
            return "Critical"
        if score >= q60:
            return "High"
        if score >= q30:
            return "Moderate"
        return "Low"

    containers_df["hotspot_tier"] = containers_df["hotspot_score"].apply(_assign_tier)
    containers_df["hotspot_rank"] = (
        containers_df["hotspot_score"].rank(ascending=False, method="min").astype(int)
    )

    # 3. Aggregate Temporal & Distribution Summaries
    monthly_all = (
        pd.concat(monthly_chunks, ignore_index=True)
        .groupby("ym", as_index=False)
        .sum(numeric_only=True)
        .sort_values("ym")
    )
    monthly_by_wt = (
        pd.concat(monthly_chunks, ignore_index=True)
        .groupby(["ym", "waste_type"], as_index=False)
        .sum(numeric_only=True)
        .sort_values(["ym", "waste_type"])
    )
    monthly_uncorr = (
        pd.concat(monthly_uncorr_chunks, ignore_index=True)
        .groupby("ym", as_index=False)
        .sum(numeric_only=True)
        .sort_values("ym")
    )
    recs_monthly_c = (
        pd.concat(recs_monthly_corr_chunks, ignore_index=True)
        .groupby("ym", as_index=False)["n"]
        .sum()
        .rename(columns={"n": "recs_corrected"})
    )
    recs_monthly_c_wt = (
        pd.concat(recs_monthly_corr_chunks, ignore_index=True)
        .groupby(["ym", "waste_type"], as_index=False)["n"]
        .sum()
        .rename(columns={"n": "recs_corrected"})
    )
    recs_monthly_u = (
        pd.concat(recs_monthly_uncorr_chunks, ignore_index=True)
        .groupby("ym", as_index=False)["n"]
        .sum()
        .rename(columns={"n": "recs_uncorrected"})
    )

    monthly_merged = (
        monthly_all.merge(recs_monthly_c, on="ym", how="left")
        .merge(recs_monthly_u, on="ym", how="left")
        .merge(
            monthly_uncorr[["ym", "fill_sum", "fill_count", "clamped_sum"]].rename(
                columns={
                    "fill_sum": "fill_sum_uncorr",
                    "fill_count": "fill_count_uncorr",
                    "clamped_sum": "clamped_sum_uncorr",
                }
            ),
            on="ym",
            how="left",
        )
        .fillna(0)
    )

    monthly_series = []
    for _, r in monthly_merged.iterrows():
        fc_cnt = max(1, int(r["fill_count"]))
        fu_cnt = max(1, int(r["fill_count_uncorr"]))
        monthly_series.append(
            {
                "month": r["ym"],
                "mean_fill": round(float(r["fill_sum"]) / fc_cnt, 2),
                "mean_fill_uncorrected": round(float(r["fill_sum_uncorr"]) / fu_cnt, 2),
                "pct_clamped_100": round(100.0 * float(r["clamped_sum"]) / fc_cnt, 2),
                "pct_ge_80": round(100.0 * float(r["ge80_sum"]) / fc_cnt, 2),
                "readings_corrected": int(r["fill_count"]),
                "readings_uncorrected": int(r["fill_count_uncorr"]),
                "collections_corrected": int(r["recs_corrected"]),
                "collections_uncorrected": int(r["recs_uncorrected"]),
            }
        )

    monthly_wt_merged = monthly_by_wt.merge(
        recs_monthly_c_wt, on=["ym", "waste_type"], how="left"
    ).fillna(0)
    monthly_by_waste_type = []
    for _, r in monthly_wt_merged.iterrows():
        cnt = max(1, int(r["fill_count"]))
        monthly_by_waste_type.append(
            {
                "month": r["ym"],
                "waste_type": r["waste_type"],
                "mean_fill": round(float(r["fill_sum"]) / cnt, 2),
                "pct_clamped_100": round(100.0 * float(r["clamped_sum"]) / cnt, 2),
                "readings": int(r["fill_count"]),
                "collections": int(r["recs_corrected"]),
            }
        )

    dow_hour_agg = (
        pd.concat(dow_hour_chunks, ignore_index=True)
        .groupby(["dow", "hour"], as_index=False)
        .sum(numeric_only=True)
    )
    dow_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    dow_hour_matrix: list[list[float | None]] = [[None] * 24 for _ in range(7)]
    dow_hour_counts: list[list[int]] = [[0] * 24 for _ in range(7)]
    dow_hour_clamped: list[list[float]] = [[0.0] * 24 for _ in range(7)]
    dow_totals = np.zeros(7, dtype=np.int64)
    dow_fill_sums = np.zeros(7, dtype=np.float64)
    dow_clamped_sums = np.zeros(7, dtype=np.int64)

    for _, r in dow_hour_agg.iterrows():
        d = int(r["dow"])
        h = int(r["hour"])
        cnt = int(r["fill_count"])
        dow_hour_counts[d][h] = cnt
        if cnt > 0:
            dow_hour_matrix[d][h] = round(float(r["fill_sum"]) / cnt, 2)
            dow_hour_clamped[d][h] = round(100.0 * float(r["clamped_sum"]) / cnt, 2)
            dow_totals[d] += cnt
            dow_fill_sums[d] += float(r["fill_sum"])
            dow_clamped_sums[d] += int(r["clamped_sum"])

    dow_summary = []
    for d in range(7):
        cnt = max(1, int(dow_totals[d]))
        dow_summary.append(
            {
                "day_index": d,
                "day": dow_names[d],
                "mean_fill": round(float(dow_fill_sums[d]) / cnt, 2),
                "pct_clamped_100": round(100.0 * float(dow_clamped_sums[d]) / cnt, 2),
                "readings": int(dow_totals[d]),
                "collections": int(recs_dow_corr[d]),
            }
        )

    # Exact 0..100 integer histogram showing 84..99 gap
    fill_histogram = [
        {
            "fill": int(v),
            "count_corrected": int(fill_hist_corr[v]),
            "count_uncorrected": int(fill_hist_uncorr[v]),
            "is_clamping_gap": 84 <= v <= 99,
        }
        for v in range(101)
    ]

    # Histogram / quantiles of Avg_Dist, Spearman, and Collection Intervals
    def _quantiles(arr: list[float]) -> dict[str, float]:
        a = np.asarray(arr, dtype=float)
        return {
            "count": int(len(a)),
            "min": round(float(np.min(a)), 2),
            "p10": round(float(np.percentile(a, 10)), 2),
            "p25": round(float(np.percentile(a, 25)), 2),
            "median": round(float(np.median(a)), 2),
            "mean": round(float(np.mean(a)), 2),
            "p75": round(float(np.percentile(a, 75)), 2),
            "p90": round(float(np.percentile(a, 90)), 2),
            "max": round(float(np.max(a)), 2),
        }

    # Binned Avg_Dist & Spearman distributions for charts
    ad_bins = np.linspace(0, 100, 21)
    ad_hist_c, _ = np.histogram(avg_dist_corr_all, bins=ad_bins)
    ad_hist_u, _ = np.histogram(avg_dist_uncorr_all, bins=ad_bins)
    sp_bins = np.linspace(-100, 100, 21)
    sp_hist_c, _ = np.histogram(spearman_corr_all, bins=sp_bins)
    sp_hist_u, _ = np.histogram(spearman_uncorr_all, bins=sp_bins)

    iv_bins = [0, 2, 4, 7, 10, 14, 21, 30, 60, 1000]
    iv_labels = ["0-2d", "2-4d", "4-7d", "7-10d", "10-14d", "14-21d", "21-30d", "30-60d", "60d+"]
    iv_hist_c, _ = np.histogram(rec_intervals_corr_all, bins=iv_bins)
    iv_hist_u, _ = np.histogram(rec_intervals_uncorr_all, bins=iv_bins)

    audit["corrected"]["avg_dist_stats"] = _quantiles(avg_dist_corr_all)
    audit["uncorrected"]["avg_dist_stats"] = _quantiles(avg_dist_uncorr_all)
    audit["corrected"]["spearman_stats"] = _quantiles(spearman_corr_all)
    audit["uncorrected"]["spearman_stats"] = _quantiles(spearman_uncorr_all)
    audit["corrected"]["spearman_negative_count"] = int(sum(1 for x in spearman_corr_all if x < 0))
    audit["uncorrected"]["spearman_negative_count"] = int(sum(1 for x in spearman_uncorr_all if x < 0))
    audit["corrected"]["interval_stats_days"] = _quantiles(rec_intervals_corr_all)
    audit["uncorrected"]["interval_stats_days"] = _quantiles(rec_intervals_uncorr_all)
    audit["missing_fill_values_84_99_count"] = int(fill_hist_corr[84:100].sum())
    audit["hotspot_tier_thresholds"] = {
        "Critical": round(q85, 2),
        "High": round(q60, 2),
        "Moderate": round(q30, 2),
        "weights": HOTSPOT_WEIGHTS,
    }
    audit["cleaning_decisions"] = [
        {
            "id": "DEC-01",
            "title": "Primary Analytical Source (Corrected)",
            "summary": "Use Corrected fill and collection files as primary analytical source while preserving UnCorrected files for data-quality comparison and robustness benchmarking.",
            "impact": f"{audit['corrected']['total_fill_rows_clean']:,} clean ({audit['corrected']['total_fill_rows_raw']:,} raw) Corrected vs {audit['uncorrected']['total_fill_rows_clean']:,} clean ({audit['uncorrected']['total_fill_rows_raw']:,} raw) UnCorrected readings; unlogged drops reduced from {audit['uncorrected']['unlogged_drops_ge_30pp']:,} to {audit['corrected']['unlogged_drops_ge_30pp']:,}.",
        },
        {
            "id": "DEC-02",
            "title": "Site-Deduplicated Haversine DBSCAN",
            "summary": "Deduplicate the 484 containers to their 244 unique (Latitude, Longitude) physical stations before Haversine DBSCAN so co-located pairs/triples do not inflate local density; project cluster labels back to all 484 individual containers.",
            "impact": "244 unique sites (238 pairs, 5 solo sites, 1 triple site) mapped cleanly back to 484 container identities.",
        },
        {
            "id": "DEC-03",
            "title": "Cycle Segmentation via Rec Cumulative Sum (Avoiding Cidx)",
            "summary": "Do not group Corrected cycles by Cidx due to 1,988 non-monotonic jumps across 325 containers and 2,779 gaps. Derive cycle_id via Rec.cumsum() and valid End_Pointer slices.",
            "impact": "Eliminates cycle-merging errors on 325/484 containers while keeping 100% alignment with in-bounds End_Pointer boundaries.",
        },
        {
            "id": "DEC-04",
            "title": "Bounds-Safe End_Pointer Slicing",
            "summary": "Guard every End_Pointer lookup with 0 <= End_Pointer < len(fill) because trailing collections logged after the last fill reading have End_Pointer == len(fill).",
            "impact": f"Safely prevented out-of-bounds indexing on {audit['corrected']['oob_end_pointer_count']} Corrected and {audit['uncorrected']['oob_end_pointer_count']} UnCorrected trailing records.",
        },
        {
            "id": "DEC-05",
            "title": "Duplicate Timestamp Resolution",
            "summary": "Compute raw index-aligned cycle boundaries first, then resolve exact duplicate timestamps by keeping the latest reading at the conflicting minute.",
            "impact": f"Resolved {audit['corrected']['duplicate_timestamps_resolved']} exact same-minute conflicts across containers 3292, 5642, 5931, 10167, and 12696.",
        },
        {
            "id": "DEC-06",
            "title": "Preserve 84–99% Top-End Sensor Clamping Characteristic",
            "summary": "Values 84–99% are absent across all 829,024 raw rows (sensor clamps directly from 83% to 100%). Treated explicitly as a physical sensor threshold without synthetic interpolation.",
            "impact": f"0 fabricated values; {int(fill_hist_corr[100]):,} clamped 100% readings tracked explicitly via overflow exposure.",
        },
        {
            "id": "DEC-07",
            "title": "Prefix-Truncated History & Outage Guarding",
            "summary": "Track the 52 containers whose early noisy histories were trimmed in Corrected files, and exclude >30-day sensor blackouts when computing container fill velocity.",
            "impact": f"{audit['corrected']['prefix_truncated_containers']} containers ({audit['corrected']['prefix_truncated_rows_dropped']:,} early rows); {audit['corrected']['gaps_gt_30d']} >30-day outages guarded.",
        },
        {
            "id": "DEC-08",
            "title": "Raw Dataset Immutability",
            "summary": "Original 1,939 files in data/raw/Deliver_data/ remain read-only and untouched; derived artifacts are persisted in data/processed/.",
            "impact": "100% reproducible pipeline directly verifiable against raw CSV files.",
        },
    ]

    temporal_payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "monthly_series": monthly_series,
        "monthly_by_waste_type": monthly_by_waste_type,
        "dow_names": dow_names,
        "dow_hour_mean_fill": dow_hour_matrix,
        "dow_hour_clamped_pct": dow_hour_clamped,
        "dow_hour_counts": dow_hour_counts,
        "dow_summary": dow_summary,
        "hourly_collection_counts": [int(x) for x in recs_hour_corr],
        "fill_histogram": fill_histogram,
        "avg_dist_distribution": [
            {
                "bin": f"{int(ad_bins[i])}-{int(ad_bins[i + 1])}",
                "corrected": int(ad_hist_c[i]),
                "uncorrected": int(ad_hist_u[i]),
            }
            for i in range(len(ad_hist_c))
        ],
        "spearman_distribution": [
            {
                "bin": f"{int(sp_bins[i])}..{int(sp_bins[i + 1])}",
                "corrected": int(sp_hist_c[i]),
                "uncorrected": int(sp_hist_u[i]),
            }
            for i in range(len(sp_hist_c))
        ],
        "collection_interval_distribution": [
            {
                "bin": iv_labels[i],
                "corrected": int(iv_hist_c[i]),
                "uncorrected": int(iv_hist_u[i]),
            }
            for i in range(len(iv_hist_c))
        ],
    }

    # Save processed outputs cleanly
    containers_df.to_csv(processed_dir / "containers_features.csv", index=False)
    with open(processed_dir / "cleaning_audit.json", "w", encoding="utf-8") as fp:
        json.dump(audit, fp, indent=2)
    with open(processed_dir / "temporal_aggregations.json", "w", encoding="utf-8") as fp:
        json.dump(temporal_payload, fp, indent=2)

    return {
        "containers_df": containers_df,
        "audit": audit,
        "temporal": temporal_payload,
    }


def load_or_build_processed(
    raw_dir: Path = RAW_DATA_DIR,
    processed_dir: Path = PROCESSED_DATA_DIR,
    force_rebuild: bool = False,
) -> dict[str, Any]:
    """Load processed artifacts from disk if present, otherwise execute the full pipeline."""
    c_path = processed_dir / "containers_features.csv"
    a_path = processed_dir / "cleaning_audit.json"
    t_path = processed_dir / "temporal_aggregations.json"

    if not force_rebuild and c_path.exists() and a_path.exists() and t_path.exists():
        containers_df = pd.read_csv(c_path)
        containers_df["co_located_ids"] = containers_df["co_located_ids"].fillna("")
        with open(a_path, "r", encoding="utf-8") as fp:
            audit = json.load(fp)
        with open(t_path, "r", encoding="utf-8") as fp:
            temporal = json.load(fp)
        return {
            "containers_df": containers_df,
            "audit": audit,
            "temporal": temporal,
        }
    return run_preprocessing_pipeline(raw_dir=raw_dir, processed_dir=processed_dir)


def load_single_container_series(
    container_id: int,
    raw_dir: Path = RAW_DATA_DIR,
) -> dict[str, Any]:
    """Load and clean the full Corrected + UnCorrected time series for a single container."""
    fc_path = raw_dir / f"Container_{container_id}_fill_Corrected_with_metrics.csv"
    fu_path = raw_dir / f"Container_{container_id}_fill_UnCorrected_with_metrics_.csv"
    rc_path = raw_dir / f"Container_{container_id}_recs_Corrected_with_metrics.csv"
    ru_path = raw_dir / f"Container_{container_id}_recs_UnCorrected_with_metrics_.csv"

    if not fc_path.exists():
        raise FileNotFoundError(f"Container {container_id} not found")

    fc_raw = _load_fill_df(fc_path)
    fu_raw = _load_fill_df(fu_path)
    rc_df = _load_recs_df(rc_path)
    ru_df = _load_recs_df(ru_path)

    # Derive safe cycle ID via Rec.cumsum() BEFORE duplicate cleanup
    fc_raw["derived_cycle_id"] = fc_raw["Rec"].cumsum().astype(int)
    fc_clean, dups_c = _clean_fill_duplicates(fc_raw)
    fu_clean, dups_u = _clean_fill_duplicates(fu_raw)

    # Downsample gracefully only if > 3000 points? No — max is 4,048 rows, Plotly handles 4k rows smoothly!
    fill_series_corr = [
        {
            "date": row["Date"].strftime("%Y-%m-%d %H:%M:%S"),
            "fill": int(row["Fill"]),
            "rec": int(row["Rec"]),
            "cycle_id": int(row["derived_cycle_id"]),
            "raw_cidx": None if pd.isna(row["Cidx"]) else int(float(row["Cidx"])),
            "max": None if pd.isna(row["Max"]) else float(row["Max"]),
            "min": None if pd.isna(row["Min"]) else float(row["Min"]),
            "mean": None if pd.isna(row["Mean"]) else float(row["Mean"]),
        }
        for _, row in fc_clean.iterrows()
    ]

    fill_series_uncorr = [
        {
            "date": row["Date"].strftime("%Y-%m-%d %H:%M:%S"),
            "fill": int(row["Fill"]),
            "rec": int(row["Rec"]),
        }
        for _, row in fu_clean.iterrows()
    ]

    recs_corr = [
        {
            "date": row["Date"].strftime("%Y-%m-%d %H:%M:%S.%f")[:-3],
            "end_pointer": int(row["End_Pointer"]),
            "is_oob": int(row["End_Pointer"]) >= len(fc_raw),
            "avg_dist": None if pd.isna(row["Avg_Dist"]) else round(float(row["Avg_Dist"]), 2),
            "spearman": None if pd.isna(row["Spearman"]) else round(float(row["Spearman"]), 2),
        }
        for _, row in rc_df.iterrows()
    ]

    recs_uncorr = [
        {
            "date": row["Date"].strftime("%Y-%m-%d %H:%M:%S.%f")[:-3],
            "end_pointer": int(row["End_Pointer"]),
            "is_oob": int(row["End_Pointer"]) >= len(fu_raw),
            "avg_dist": None if pd.isna(row["Avg_Dist"]) else round(float(row["Avg_Dist"]), 2),
            "spearman": None if pd.isna(row["Spearman"]) else round(float(row["Spearman"]), 2),
        }
        for _, row in ru_df.iterrows()
    ]

    return {
        "fill_corrected": fill_series_corr,
        "fill_uncorrected": fill_series_uncorr,
        "recs_corrected": recs_corr,
        "recs_uncorrected": recs_uncorr,
        "duplicates_resolved_corrected": dups_c,
        "duplicates_resolved_uncorrected": dups_u,
    }
