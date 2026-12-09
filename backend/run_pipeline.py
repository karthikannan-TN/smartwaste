from app.pipeline import run_preprocessing_pipeline

if __name__ == "__main__":
    result = run_preprocessing_pipeline()
    df = result["containers_df"]
    audit = result["audit"]
    print(f"Processed {len(df)} containers across {audit['unique_sites']} unique sites.")
    print(f"Hotspot score summary: min={df['hotspot_score'].min()}, median={df['hotspot_score'].median()}, max={df['hotspot_score'].max()}")
    print("Hotspot tiers:", df["hotspot_tier"].value_counts().to_dict())
    print("Duplicate timestamps resolved (Corrected):", audit["corrected"]["duplicate_timestamps_resolved"])
    print("OOB End_Pointers guarded (Corrected):", audit["corrected"]["oob_end_pointer_count"])
    print("Cidx non-monotonic transitions detected:", audit["corrected"]["cidx_non_monotonic_transitions"])
    print("Missing 84-99 count:", audit["missing_fill_values_84_99_count"])
