"""Test whether recent district crop yield can be predicted better than simple averages, and save a history summary.

Data: "Area, Production, Yield (APY)", India Data Portal, Open Data Commons Attribution License, built from the
Directorate of Economics and Statistics and UPAg (Ministry of Agriculture and Farmers Welfare):
https://ckandev.indiadataportal.com/dataset/area-production-yield-apy
The first file covers 1997-98 to 2022-23, the second 2013-14 to 2024-25.

    python evaluate_modern_yield.py crop-wise.csv upag.csv --report report.json --history yield-history.json
"""

import argparse
import hashlib
import json
import re
from pathlib import Path

import pandas as pd
from evaluate_yield_panel import STATE, add_past, evaluate

# Names in the first file, then in the second. Cotton is left out: its production is in bales.
CROPS = {
    "rice": ("Rice", "Rice"),
    "maize": ("Maize", "Maize"),
    "bajra": ("Bajra", "Bajra"),
    "sorghum": ("Jowar", "Jowar"),
    "ragi": ("Ragi", "Ragi"),
    "groundnut": ("Groundnut", "Groundnut"),
    "blackgram": ("Urad", "Urad"),
    "greengram": ("Moong(Green Gram)", "Moong"),
    "sesame": ("Sesamum", "Sesamum"),
    "sugarcane": ("Sugarcane", "Sugarcane"),
}
SELECTION_YEARS = (2018, 2019, 2020)
TEST_YEARS = (2021, 2022, 2023, 2024)
UPAG_FROM = 2013
HISTORY_FROM = 2015
MINIMUM_AREA = 1000  # hectares; smaller areas give unstable reported yields
CURRENT_NAMES = {
    "Sivaganga": "Sivaganga",
    "The Nilgiris": "Nilgiris",
    "Thiruvallur": "Tiruvallur",
    "Thiruvarur": "Tiruvarur",
    "Thoothukkudi": "Thoothukudi",
}


def yearly(frame, crop):
    """Season rows added up to one row per district and year. The separate "Total" rows repeat them."""
    rows = frame[(frame["crop_name"] == crop) & (frame["season"] != "Total")].copy()
    rows["Year"] = rows["year"].str.slice(0, 4).astype(int)
    rows = rows[rows["area"] > 0]
    keys = ["state_name", "district_name", "Year"]
    if rows.duplicated([*keys, "season"]).any():
        raise ValueError(f"{crop}: a season is reported twice")
    # A year with one unreported season would understate the harvest, so the whole year is dropped.
    whole = rows.groupby(keys)["production"].transform(lambda values: values.gt(0).all())
    return rows[whole].groupby(keys, as_index=False)[["area", "production"]].sum()


def crop_table(first, second, crop):
    names = CROPS[crop]
    old, new = yearly(first, names[0]), yearly(second, names[1])
    both = old.merge(new, on=["state_name", "district_name", "Year"])
    tamil = both[both["state_name"] == STATE]
    agreement = float(
        ((tamil["production_x"] - tamil["production_y"]).abs() <= 0.02 * tamil["production_y"]).mean()
    )
    table = pd.concat([old[old["Year"] < UPAG_FROM], new[new["Year"] >= UPAG_FROM]], ignore_index=True)
    table["yield"] = 1000 * table["production"] / table["area"]
    # Entry mistakes elsewhere in India: a yield ten times the crop's usual one is not a harvest.
    usual = table["yield"].median()
    table = table[(table["area"] >= MINIMUM_AREA) & table["yield"].between(usual / 10, usual * 10)]
    table = table.rename(columns={"state_name": "State Name", "district_name": "Dist Name"})
    table["Dist Code"] = table["State Name"] + "/" + table["Dist Name"].str.replace(r"\s+", " ", regex=True)
    return add_past(table.sort_values(["Dist Code", "Year"])), table, round(agreement, 3)


def district_history(tables):
    crops = {}
    for crop, table in tables.items():
        rows = table[(table["State Name"] == STATE) & (table["Year"] >= HISTORY_FROM)]
        crops[crop] = {
            CURRENT_NAMES.get(district, district): {
                "years": len(group),
                "median": round(float(group["yield"].median())),
                "low": round(float(group["yield"].min())),
                "high": round(float(group["yield"].max())),
                "last_year": int(group["Year"].max()),
            }
            for district, group in rows.groupby("Dist Name")
            if len(group) >= 4
        }
    return {
        "source": "Directorate of Economics and Statistics and UPAg district statistics, via India Data Portal",
        "source_url": "https://ckandev.indiadataportal.com/dataset/area-production-yield-apy",
        "license": "ODC-BY",
        "unit": "kg/ha",
        "period": [HISTORY_FROM, max(TEST_YEARS)],
        "crops": crops,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("first", type=Path)
    parser.add_argument("second", type=Path)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--history", type=Path, required=True)
    args = parser.parse_args()
    first, second = pd.read_csv(args.first, low_memory=False), pd.read_csv(args.second, low_memory=False)
    crops, full = {}, {}
    for crop in CROPS:
        table, full[crop], agreement = crop_table(first, second, crop)
        crops[crop] = {
            "rows_used": len(table),
            "agreement_between_files": agreement,
            "before_season": evaluate(table, False, SELECTION_YEARS, TEST_YEARS),
        }
    report = {
        "files_sha256": [hashlib.sha256(path.read_bytes()).hexdigest() for path in (args.first, args.second)],
        "state": STATE,
        "selection_years": SELECTION_YEARS,
        "test_years": TEST_YEARS,
        "unit": "kg/ha",
        "crops": crops,
    }
    args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    history = json.dumps(district_history(full), indent=2)
    args.history.write_text(re.sub(r"\[\s+(\d+),\s+(\d+)\s+\]", r"[\1, \2]", history) + "\n", encoding="utf-8")
    for crop, row in crops.items():
        result = row["before_season"]
        print(
            crop,
            result["chosen"],
            result["later_years"],
            result["later_years_unseen_districts"],
            result["comparison_baseline"],
            result["baselines"][result["comparison_baseline"]],
            result["mae_change_95_percent_interval"],
            result["beats_baseline"],
            row["agreement_between_files"],
        )


if __name__ == "__main__":
    main()
