"""Extract four additional cereal tables from the verified 2024–25 DES layout."""

import argparse
import csv
from hashlib import sha256
from pathlib import Path

from extract_des_paddy import REPORT_SHA, SOURCE, read_columns

# Each page specification is (PDF page, district column start, numeric right edges).
# State totals are independently transcribed checks in hectares, tonnes, and kg/ha.
LAYOUTS = {
    "Jowar": (
        (152, 73, (246.5, 348.6, 456.2)),
        (317, 85, (207.3, 259.3, 311.2)),
        (303, 83, (360.7, 401.6, 443.8)),
        ([149340, 189236, 338576], [193106, 216985, 410091], [1293, 1147, 1211]),
    ),
    "Bajra": (
        (153, 83, (244.2, 345.6, 447.0)),
        (317, 85, (355.8, 399.5, 447.8)),
        (304, 94, (215.7, 259.1, 302.6)),
        ([38712, 13153, 51865], [102661, 21003, 123664], [2652, 1597, 2384]),
    ),
    "Ragi": (
        (154, 87, (254.4, 343.3, 442.1)),
        (318, 88, (206.6, 249.6, 291.9)),
        (304, 94, (346.0, 389.5, 432.9)),
        ([48220, 16059, 64279], [189115, 111481, 300597], [3922, 6942, 4676]),
    ),
    "Maize": (
        (155, 64, (240.5, 351.7, 464.9)),
        (316, 62, (374.1, 420.7, 470.9)),
        (305, 83, (201.7, 242.1, 282.4)),
        ([233151, 252270, 485420], [1380966, 1282635, 2663601], [5923, 5084, 5487]),
    ),
}


def extract(pdf):
    for crop, (area_layout, production_layout, yield_layout, expected) in LAYOUTS.items():
        tables = [
            read_columns(pdf.pages[page - 1], start, start + 60, [(x - 2, x + 2) for x in positions])
            for page, start, positions in (area_layout, production_layout, yield_layout)
        ]
        area, production, rates = tables
        if not list(area) == list(production) == list(rates):
            raise ValueError(f"District roster mismatch for {crop}")
        if tuple(table["State"] for table in tables) != expected:
            raise ValueError(f"State totals mismatch for {crop}")
        for district in area:
            for index, season in enumerate(("Kharif", "Rabi", "Combined")):
                hectares, tonnes, rate = (table[district][index] for table in tables)
                difference = (
                    None if None in (hectares, tonnes, rate) else round(tonnes - hectares * rate / 1000, 3)
                )
                yield {
                    "district_as_printed": district,
                    "agricultural_year": "2024-25",
                    "boundary_version": "DES report 5/2026, 38 districts as printed",
                    "crop": crop,
                    "season_as_printed": season,
                    "area_ha": hectares,
                    "production_tonnes": tonnes,
                    "yield_kg_ha": rate,
                    "production_minus_area_times_yield_tonnes": difference,
                    "source_url": SOURCE,
                    "source_sha256": REPORT_SHA,
                    "area_pdf_page": area_layout[0],
                    "production_pdf_page": production_layout[0],
                    "yield_pdf_page": yield_layout[0],
                }


if __name__ == "__main__":
    import pdfplumber

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    parser.add_argument("csv", type=Path)
    args = parser.parse_args()
    if sha256(args.pdf.read_bytes()).hexdigest() != REPORT_SHA:
        parser.error("The PDF does not match the reviewed report checksum.")
    with pdfplumber.open(args.pdf) as pdf:
        records = list(extract(pdf))
    with args.csv.open("x", encoding="utf-8", newline="") as output:
        writer = csv.DictWriter(output, fieldnames=list(records[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(records)
    print(f"{len(records)} records across {len(LAYOUTS)} crops; source inspection only")
