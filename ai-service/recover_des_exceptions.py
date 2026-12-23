"""Recover exception pages from ruled PDF cells with explicit column identities."""

import argparse
import csv
import json
import re
from hashlib import sha256
from pathlib import Path

import pdfplumber
from normalize_des_tables import ALIASES, FIELDS, MISSING, NUMBER


def recover(page, identity):
    words = page.extract_words()
    headers = []
    for one in words:
        if one["text"] != "1":
            continue
        line = sorted(
            (word for word in words if abs(word["top"] - one["top"]) < 2), key=lambda word: word["x0"]
        )
        if (
            len(line) >= 3
            and [word["text"] for word in line[:2]] == ["1", "2"]
            and all(word["text"].isdigit() for word in line)
        ):
            headers.append(line)
    if len(headers) != 1:
        return [], "ambiguous_coordinate_header"
    header = headers[0]
    columns = [int(word["text"]) for word in header]
    if columns != sorted(set(columns)):
        return [], "unordered_coordinate_header"
    verticals = sorted(
        {
            round(edge["x0"], 1)
            for edge in page.edges
            if abs(edge["x0"] - edge["x1"]) < 0.2 and edge["height"] > 40
        }
    )
    bounds = []
    for word in header:
        center = (word["x0"] + word["x1"]) / 2
        left = [value for value in verticals if value < center]
        right = [value for value in verticals if value > center]
        if not left or not right:
            return [], "missing_ruled_column"
        bounds.append((max(left), min(right)))
    if len(set(bounds)) != len(bounds):
        return [], "merged_ruled_header"
    separated = []
    for word in words:
        merged = re.fullmatch(r"(\d{1,2})([A-Za-z].+)", word["text"])
        if merged and bounds[0][0] <= word["x0"] < bounds[0][1]:
            separated.extend(
                [
                    {**word, "text": merged[1], "x1": bounds[0][1] - 0.1},
                    {**word, "text": merged[2], "x0": bounds[1][0] + 0.1},
                ]
            )
        else:
            separated.append(word)
    words = separated
    serial_left, serial_right = bounds[0]
    anchors = [
        word
        for word in words
        if serial_left <= (word["x0"] + word["x1"]) / 2 <= serial_right
        and word["top"] > header[0]["bottom"]
        and re.fullmatch(r"\d{1,2}\.?", word["text"])
    ]
    anchors = sorted(anchors, key=lambda word: word["top"])
    if [int(word["text"].rstrip(".")) for word in anchors] != list(
        range(1, len(anchors) + 1)
    ) or not 30 <= len(anchors) <= 38:
        return [], "incomplete_coordinate_roster"
    cells = []
    rejected = []
    for index, anchor in enumerate(anchors):
        line = [word for word in words if abs(word["top"] - anchor["top"]) < 3]
        top = (anchors[index - 1]["top"] + anchor["top"]) / 2 if index else header[0]["bottom"]
        bottom = (
            (anchor["top"] + anchors[index + 1]["top"]) / 2
            if index + 1 < len(anchors)
            else anchor["bottom"] + 4
        )
        district_words = [word for word in words if top < word["top"] < bottom]
        district = " ".join(
            word["text"]
            for word in sorted(district_words, key=lambda word: (word["top"], word["x0"]))
            if bounds[1][0] < (word["x0"] + word["x1"]) / 2 < bounds[1][1]
        )
        district = re.sub(r"(?<=[a-z]) ([a-z])$", r"\1", district)
        if not district:
            rejected.append(f"district_{anchor['text']}_label_missing")
            continue
        for column, (left, right) in zip(columns[2:], bounds[2:]):
            selected = sorted(
                (word for word in line if left < (word["x0"] + word["x1"]) / 2 < right),
                key=lambda word: word["x0"],
            )
            values = [word["text"] for word in selected]
            if (
                len(values) > 1
                and all(value.isdecimal() for value in values)
                and all(
                    -0.15 <= following["x0"] - previous["x1"] < 1.5
                    for previous, following in zip(selected, selected[1:])
                )
            ):
                values = ["".join(values)]
            annotated = len(values) == 1 and re.fullmatch(r"[#@*]+|-\d+(?:\.\d+)?", values[0])
            if len(values) > 1 or (
                not annotated
                and any(value not in MISSING and not NUMBER.fullmatch(value) for value in values)
            ):
                rejected.append(f"district_{anchor['text']}_column_{column}_ambiguous")
                continue
            value = (
                values[0].replace(",", "") if values and values[0] not in MISSING and not annotated else None
            )
            label = " ".join(district.casefold().split())
            cells.append(
                {
                    **identity,
                    "district_number": int(anchor["text"].rstrip(".")),
                    "district_as_printed": district,
                    "district_label": ALIASES.get(label, label),
                    "boundary_reference": identity["report_year"] + ":" + identity["report_sha256"],
                    "column_number": column,
                    "reading": value,
                    "reading_status": (
                        "source_annotation_" + values[0]
                        if annotated
                        else "reported"
                        if value is not None
                        else "source_blank_or_missing"
                    ),
                    "measurement_kind": {"IV-A": "area", "IV-B": "area", "V-A": "yield", "V-B": "production"}[
                        identity["table"]
                    ],
                    "review_status": "coordinate_recovery_units_crop_season_and_boundary_unverified",
                }
            )
    return cells, ";".join(rejected) if rejected else None


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("exceptions", type=Path)
    parser.add_argument("pdf_directory", type=Path)
    parser.add_argument("new_output", type=Path)
    args = parser.parse_args()
    args.new_output.mkdir()
    pages = {}
    for line in args.exceptions.open(encoding="utf8"):
        issue = json.loads(line)
        identity = {key: issue[key] for key in ("report_year", "report_sha256", "table", "pdf_page")}
        pages[(issue["report_year"], issue["pdf_page"])] = identity
    count = 0
    with (
        (args.new_output / "cells.csv").open("x", encoding="utf8", newline="") as output,
        (args.new_output / "exceptions.jsonl").open("x", encoding="utf8") as rejected,
    ):
        writer = csv.DictWriter(output, fieldnames=FIELDS, lineterminator="\n")
        writer.writeheader()
        for year in sorted({year for year, _ in pages}):
            path = args.pdf_directory / (year + ".pdf")
            expected = next(item["report_sha256"] for (y, _), item in pages.items() if y == year)
            if sha256(path.read_bytes()).hexdigest() != expected:
                raise ValueError("PDF checksum mismatch")
            with pdfplumber.open(path) as pdf:
                for (y, number), identity in sorted(pages.items()):
                    if y != year:
                        continue
                    page = pdf.pages[number - 1]
                    cells, reason = recover(page, identity)
                    writer.writerows(cells)
                    count += len(cells)
                    if reason:
                        rejected.write(json.dumps({**identity, "reason": reason}) + "\n")
                    page.close()
            print(year, count, flush=True)
