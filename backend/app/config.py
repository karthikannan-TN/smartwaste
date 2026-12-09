from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
RAW_DATA_DIR = PROJECT_ROOT / "data" / "raw" / "Deliver_data"
PROCESSED_DATA_DIR = PROJECT_ROOT / "data" / "processed"

DEFAULT_EPS_METERS = 800.0
DEFAULT_MIN_SAMPLES = 4
EARTH_RADIUS_METERS = 6371000.0

EPS_GRID_METERS = [250, 350, 500, 650, 800, 1000, 1250, 1500, 2000]
MIN_SAMPLES_GRID = [3, 4, 5, 6]

HOTSPOT_WEIGHTS = {
    "overflow_exposure": 0.30,
    "mean_fill_intensity": 0.25,
    "fill_velocity": 0.20,
    "pre_collection_overflow": 0.15,
    "collection_demand": 0.10,
}

WASTE_TYPE_LABELS = {
    "Embalagens de papel e cartão": "Paper & Cardboard",
    "Mistura de embalagens": "Mixed Packaging",
}
