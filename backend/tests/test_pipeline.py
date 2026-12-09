import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.clustering import compute_model_analysis, run_dbscan_clustering
from app.main import app
from app.pipeline import load_or_build_processed, load_single_container_series


def test_processed_dataset_integrity():
    data = load_or_build_processed()
    df = data["containers_df"]
    audit = data["audit"]

    assert len(df) == 484
    assert df["site_id"].nunique() == 244
    assert audit["corrected"]["duplicate_timestamps_resolved"] == 5
    assert audit["corrected"]["oob_end_pointer_count"] == 443
    assert audit["corrected"]["cidx_non_monotonic_transitions"] == 1988
    assert audit["missing_fill_values_84_99_count"] == 0
    assert df["hotspot_score"].between(0, 100).all()


def test_site_deduplicated_dbscan_preserves_all_containers():
    data = load_or_build_processed()
    df = data["containers_df"]
    res = run_dbscan_clustering(df, eps_meters=800, min_samples=4, mode="site_deduplicated")

    assert len(res["containers"]) == 484
    assert len(res["sites"]) == 244
    assert res["metrics"]["n_clusters"] == 14
    assert res["metrics"]["noise_sites"] == 65
    assert 0.60 < (res["metrics"]["silhouette_score"] or 0.0) < 0.70


def test_single_container_series_edge_cases():
    # Container 629 has non-monotonic Cidx jumps; Container 3292 has duplicate timestamps;
    # Container 192 has trailing End_Pointer == len(fill)
    for cid in [629, 3292, 192]:
        s = load_single_container_series(cid)
        assert len(s["fill_corrected"]) > 0
        assert len(s["recs_corrected"]) > 0
    s_3292 = load_single_container_series(3292)
    assert s_3292["duplicates_resolved_corrected"] == 1


def test_model_analysis_sensitivity_grid():
    data = load_or_build_processed()
    ma = compute_model_analysis(data["containers_df"])
    assert len(ma["k_distance_curves"]["k=4"]) == 244
    assert len(ma["sensitivity_grid"]) == 36


def test_fastapi_endpoints():
    with TestClient(app) as client:
        for route in [
            "/api/health",
            "/api/overview",
            "/api/cleaning-audit",
            "/api/containers?limit=10",
            "/api/containers/6888",
            "/api/hotspot-map?eps_meters=800&min_samples=4",
            "/api/temporal",
            "/api/clusters?eps_meters=800&min_samples=4",
            "/api/model-analysis",
        ]:
            resp = client.get(route)
            assert resp.status_code == 200
            assert "NaN" not in resp.text
