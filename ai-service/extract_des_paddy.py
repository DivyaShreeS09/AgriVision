"""Extract an auditable local sample from Tamil Nadu DES report 5/2026."""

import argparse
import csv
import re
from hashlib import sha256

REPORT_SHA = "49bbd356b1aab315a53e9a62ef0ba9a124a90c5975231146fb1bab0498f7eb75"
SEASONS = ("Kar / Kuruvai / Sornavari", "Samba / Thaladi / Pishanam", "Navarai / Kodai", "Combined")
SOURCE = "https://drive.google.com/file/d/1uONHRwuvU9-EhDGD1v0XC0OWqAVOZtV6/view"


def read_columns(page, district_start, district_end, boundaries):
    words = page.extract_words()
    start = next(
        word for word in words if word["text"] == "Chennai" and abs(word["x0"] - district_start) <= 2
    )
    end = next(
        word
        for word in words
        if word["text"].casefold() == "state"
        and word["top"] > start["top"]
        and district_start <= word["x0"] < district_end
    )
    serials = [
        word
        for word in words
        if word["x1"] < district_start
        and word["text"].isdigit()
        and start["top"] - 2 <= word["top"] < end["top"] - 2
    ]
    if [int(word["text"]) for word in serials] != list(range(1, 39)):
        raise ValueError(f"Incomplete district roster on PDF page {page.page_number}")
    values = {}
    for anchor in [*serials, end]:
        line = [word for word in words if abs(word["top"] - anchor["top"]) < 3]
        district = (
            "State"
            if anchor is end
            else " ".join(word["text"] for word in line if district_start - 2 <= word["x0"] < district_end)
        )
        fields = []
        for left, right in boundaries:
            cells = [word["text"] for word in line if left < word["x1"] <= right]
            if len(cells) > 1 or (cells and not re.fullmatch(r"\d+|[-–—]", cells[0])):
                raise ValueError(f"Ambiguous cell on PDF page {page.page_number}: {district} {cells}")
            fields.append(int(cells[0]) if cells and cells[0].isdigit() else None)
        if not district or district in values:
            raise ValueError(f"Ambiguous district on PDF page {page.page_number}")
        values[district] = fields
    return values


def extract(pdf):
    # PDF page numbers. Printed pages are twelve pages earlier.
    first_area = read_columns(pdf.pages[148], 99, 164, [(258, 302), (388, 433)])
    second_area = read_columns(pdf.pages[149], 98, 164, [(249, 298), (385, 434)])
    yields = read_columns(pdf.pages[302], 83, 160, [(177, 208), (208, 247), (247, 288), (288, 325)])
    production = read_columns(pdf.pages[315], 62, 135, [(147, 184), (184, 229), (229, 281), (281, 330)])
    if not (list(first_area) == list(second_area) == list(yields) == list(production)):
        raise ValueError("District rosters differ across the printed tables")
    if [*first_area["State"], *second_area["State"]] != [383767, 1379246, 394742, 2157755]:
        raise ValueError("Area verification values differ from the printed state row")
    if yields["State"] != [3689, 3008, 3874, 3288] or production["State"] != [
        1415750,
        4148841,
        1529225,
        7093817,
    ]:
        raise ValueError("Yield or production verification values differ from the printed state row")
    records = []
    for district, rate in yields.items():
        for index, (area, output, yield_rate) in enumerate(
            zip(first_area[district] + second_area[district], production[district], rate)
        ):
            error = (
                None if None in (area, output, yield_rate) else round(output - (area * yield_rate / 1000), 3)
            )
            records.append(
                {
                    "district_as_printed": district,
                    "agricultural_year": "2024-25",
                    "boundary_version": "DES report 5/2026, 38 districts as printed",
                    "crop": "Rice",
                    "season_as_printed": SEASONS[index],
                    "area_ha": area,
                    "production_tonnes": output,
                    "yield_kg_ha": yield_rate,
                    "production_minus_area_times_yield_tonnes": error,
                    "source_url": SOURCE,
                    "source_sha256": REPORT_SHA,
                    "area_pdf_page": 149 if index < 2 else 150,
                    "production_pdf_page": 316,
                    "yield_pdf_page": 303,
                }
            )
    return records


if __name__ == "__main__":
    from pathlib import Path

    import pdfplumber

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path)
    parser.add_argument("output", type=Path, help="New local CSV for source inspection")
    args = parser.parse_args()
    if sha256(args.report.read_bytes()).hexdigest() != REPORT_SHA:
        parser.error("Unexpected source PDF checksum. Review the tables before adding another report layout.")
    with pdfplumber.open(args.report) as pdf:
        rows = extract(pdf)
    with args.output.open("x", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    print(f"{len(rows)} records from one agricultural year; source inspection only")
