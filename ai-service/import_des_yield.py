"""Normalize a pinned mirror of DES crop statistics for historically stable Tamil Nadu series."""

import argparse
import json
from hashlib import sha256
from pathlib import Path

import pandas as pd
from yield_model import COLUMNS, validate_csv

SOURCE = "https://data.gov.in/catalog/district-wise-season-wise-crop-production-statistics-0"
MIRROR = "https://raw.githubusercontent.com/ankitaS11/Crop-Yield-Prediction-in-India-using-ML/master/crop_production.csv"
LICENSE = "Government Open Data License - India"
CROPS = {"Rice", "Maize", "Groundnut", "Bajra", "Ragi"}
# Conservative subset excludes districts affected by known splits in and after the series.
DISTRICTS = {
    "CUDDALORE",
    "DINDIGUL",
    "KANNIYAKUMARI",
    "KARUR",
    "MADURAI",
    "NAMAKKAL",
    "PUDUKKOTTAI",
    "RAMANATHAPURAM",
    "SIVAGANGA",
    "THANJAVUR",
    "THE NILGIRIS",
    "THENI",
    "THIRUVALLUR",
    "THIRUVARUR",
    "TIRUCHIRAPPALLI",
    "TIRUVANNAMALAI",
    "TUTICORIN",
    "VIRUDHUNAGAR",
}
RENAME = dict(
    State_Name="state",
    District_Name="district",
    Crop="crop",
    Season="season",
    Crop_Year="year",
    Area="area_hectares",
    Production="production_tonnes",
)


def normalize(path):
    raw = path.read_bytes()
    expected = "5b2637058ca4aff2ef7c0e0f2f391bca712300d082693b585f489871fd91d520"
    if sha256(raw).hexdigest() != expected:
        raise ValueError("DES mirror digest changed; verify provenance before importing")
    table = pd.read_csv(path).rename(columns=RENAME)
    if not set(COLUMNS).issubset(table):
        raise ValueError("Unexpected DES source schema")
    for key in ("state", "district", "crop", "season"):
        table[key] = table[key].str.strip()
    selected = table.loc[
        (table["state"] == "Tamil Nadu")
        & table["district"].isin(DISTRICTS)
        & table["crop"].isin(CROPS)
        & table["year"].between(2005, 2013),
        COLUMNS,
    ]
    selected = selected.drop_duplicates()
    labels = COLUMNS[:5]
    conflicting = selected.duplicated(labels, keep=False)
    usable = selected.loc[~conflicting].sort_values(labels)
    csv = usable.to_csv(index=False).encode("utf-8")
    validated, omitted = validate_csv(csv)
    if validated.empty:
        raise ValueError("No valid rows after normalization")
    metadata = {
        "publisher": "Directorate of Economics and Statistics, Government of India",
        "source_url": SOURCE,
        "mirror_url": MIRROR,
        "license": LICENSE,
        "raw_sha256": sha256(raw).hexdigest(),
        "normalized_sha256": sha256(csv).hexdigest(),
        "source_units": {"area": "hectares", "production": "tonnes"},
        "raw_rows": len(table),
        "selected_rows": len(selected),
        "conflicting_rows_excluded": int(conflicting.sum()),
        "invalid_or_missing_rows": omitted,
        "usable_rows": len(validated),
        "districts": sorted(validated["district"].unique()),
        "crops": sorted(validated["crop"].unique()),
        "seasons": sorted(validated["season"].unique()),
        "years": [int(x) for x in sorted(validated["year"].unique())],
    }
    return csv, metadata


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("raw", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.raw.stat().st_size > 40_000_000:
        parser.error("Input exceeds 40 MB")
    csv, metadata = normalize(args.raw)
    args.output.write_bytes(csv)
    args.output.with_suffix(".provenance.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    print(json.dumps(metadata, indent=2))
