# SmartWaste AI

Full-stack environmental intelligence platform for waste container fill-level analytics, Haversine DBSCAN spatial clustering, and explainable overflow hotspot prioritization.

## Architecture

- **`data/raw/Deliver_data/`**: Untouched raw dataset (1,939 files across 484 containers at 244 unique coordinates).
- **`data/processed/`**: Derived clean feature tables (`containers_features.csv`), documented cleaning audit (`cleaning_audit.json`), and temporal aggregations (`temporal_aggregations.json`).
- **`backend/`**: Python + FastAPI + Pandas + NumPy + Scikit-learn backend serving REST analytics and dynamic Haversine DBSCAN clustering.
- **`frontend/`**: Next.js 16 + React 19 + TypeScript + Tailwind CSS v4 + Plotly.js (including MapLibre GL `scattermap`) frontend with 5 analytical dashboard views plus a landing page.

## Key Data Engineering Decisions

1. **Primary vs Robustness Source**: Uses `Corrected` files (`788,590` clean / `788,595` raw rows, `31,705` collections) as the primary analytical source while retaining `UnCorrected` (`829,019` clean / `829,024` raw rows, `31,519` collections) for robustness comparison.
2. **Site-Deduplicated Haversine DBSCAN**: Deduplicates the `484` containers to `244` unique `(Latitude, Longitude)` stations (`238` paired, `5` solo, `1` triple) before DBSCAN so co-located bins do not inflate local density, then maps clusters back to all `484` containers.
3. **Rec-Derived Cycle Segmentation**: Never groups Corrected cycles directly by `Cidx` (`1,988` non-monotonic jumps across `325` containers and `2,779` gaps); derives cycle boundaries using `Rec.cumsum()` and bounds-checked `End_Pointer` slices.
4. **Safe `End_Pointer` Bounds**: Explicitly guards `End_Pointer == len(fill)` (`443` Corrected, `448` UnCorrected trailing collections).
5. **Duplicate Timestamp Resolution**: Extracts cycle boundaries before dropping `5` same-minute duplicate timestamp conflicts (`3292`, `5642`, `5931`, `10167`, `12696`).
6. **Sensor Top-End Clamping (84–99% Absent)**: Preserves the physical sensor jump from `83%` to `100%` without inventing or interpolating `84–99%` values.
7. **Explainable Hotspot Score & Empirical Tiers**: Weighted 5-component score (`30%` overflow exposure `>=80%`, `25%` mean fill intensity, `20%` p95-normalized fill velocity, `15%` pre-collection `100%` overflow rate, `10%` p95-normalized collection demand; observed range `6.71–74.58`). Tiers follow empirical quantiles: `Critical >= 37.51` (`p85`, `73` bins), `High >= 28.61` (`p60`, `121` bins), `Moderate >= 19.50` (`p30`, `145` bins), `Low < 19.50` (`145` bins).

## Running Locally

### 1. Backend (FastAPI on port 8000)
```bash
cd backend
python run_pipeline.py   # optional; runs automatically on startup if data/processed is missing
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 2. Frontend (Next.js on port 3000)
```bash
cd frontend
npm run build
npm run start -- --port 3000
```

Then open `http://127.0.0.1:3000`.
