"""Compare rows read from Tamil Nadu season and crop reports with an independently licensed panel.

A match shows that a table was read correctly. It does not grant permission to train on the reports,
so this script never changes a row's review status.

    python cross_check_des.py candidate-apy.csv panel.csv > evaluations/des-cross-check.json
"""

import csv
import json
import sys

CROPS = {"Rice": "RICE", "Bajra": "PEARL MILLET"}
YEARS = ("2014", "2015")
MINIMUM_HECTARES = 500
# Spellings used by the panel, where they differ from the reports.
PANEL_NAMES = {
    "dindigul": "dindigul anna",
    "kanniyakumari": "kanyakumari",
    "perambalur": "perambular",
    "ramanathapuram": "ramananthapuram",
    "tiruchirappalli": "thiruchirapalli",
    "tirunelveli": "thirunelveli",
    "tiruppur": "thiruppur",
    "tiruvallur": "thiruvallur",
    "tiruvannamalai": "thiruvannamalai",
}


def read_panel(path):
    """Return {(district, crop, year): (hectares, tonnes)}; the panel prints both in thousands."""
    values = {}
    with open(path, encoding="utf-8") as file:
        for row in csv.DictReader(file):
            if row["State Name"] != "Tamil Nadu" or row["Year"] not in YEARS:
                continue
            for crop, column in CROPS.items():
                area = float(row[f"{column} AREA (1000 ha)"] or 0) * 1000
                production = float(row[f"{column} PRODUCTION (1000 tons)"] or 0) * 1000
                values[row["Dist Name"].lower(), crop, row["Year"]] = (area, production)
    return values


def close(value, reference, floor):
    return abs(value - reference) <= max(floor, 0.02 * reference)


def compare(candidate_path, panel):
    results = {}
    with open(candidate_path, encoding="utf-8") as file:
        for row in csv.DictReader(file):
            crop, year, district = row["crop"], row["year"], row["district"]
            if row["season"] != "Annual total" or crop not in CROPS or year not in YEARS:
                continue
            reference = panel.get((PANEL_NAMES.get(district, district), crop, year))
            if not reference or reference[0] < MINIMUM_HECTARES or not row["area_hectares"]:
                continue
            result = results.setdefault(f"{crop} {year}", {"compared": 0, "both_match": 0, "differs": []})
            result["compared"] += 1
            if close(float(row["area_hectares"]), reference[0], 20) and close(
                float(row["production_tonnes"] or 0), reference[1], 50
            ):
                result["both_match"] += 1
            else:
                result["differs"].append(district)
    return results


if __name__ == "__main__":
    candidate_file, panel_file = sys.argv[1:]
    report = {
        "checked": "annual totals; area and production within 2 percent; districts with at least 500 ha",
        "results": compare(candidate_file, read_panel(panel_file)),
    }
    print(json.dumps(report, indent=1))
