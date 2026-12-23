"""Reconcile independently recovered DES cells and isolate conflicting readings."""

import argparse
import csv
import json
import re
from collections import Counter, defaultdict
from decimal import Decimal
from hashlib import sha256
from itertools import groupby
from pathlib import Path

from normalize_des_tables import ALIASES, FIELDS

KEY = ["report_sha256", "table", "pdf_page", "district_number", "column_number"]

ALIASED_CROPS = {
    "Rice": ["PADDY", "RICE"],
    "Wheat": ["WHEAT"],
    "Jowar": ["JOWAR", "CHOLAM"],
    "Bajra": ["BAJRA", "CUMBU"],
    "Ragi": ["RAGI"],
    "Maize": ["MAIZE"],
    "Small millets": ["SMALL MILLETS"],
    "Red gram": ["REDGRAM", "RED GRAM"],
    "Black gram": ["BLACKGRAM", "BLACK GRAM"],
    "Green gram": ["GREENGRAM", "GREEN GRAM"],
    "Bengal gram": ["BENGALGRAM", "BENGAL GRAM"],
    "Horse gram": ["HORSEGRAM", "HORSE GRAM"],
    "Groundnut": ["GROUNDNUT", "GROUND NUT"],
    "Gingelly": ["GINGELLY", "SESAMUM"],
    "Castor": ["CASTOR"],
    "Sunflower": ["SUNFLOWER"],
    "Cotton": ["COTTON"],
    "Coconut": ["COCONUT"],
    "Sugarcane": ["SUGARCANE"],
    "Banana": ["BANANA"],
    "Mango": ["MANGO"],
    "Guava": ["GUAVA"],
    "Grapes": ["GRAPES"],
    "Jackfruit": ["JACK"],
    "Lemon": ["LEMON"],
    "Orange": ["ORANGE"],
    "Papaya": ["PAPAYA"],
    "Pineapple": ["PINEAPPLE"],
    "Sapota": ["SAPOTA"],
    "Potato": ["POTATO"],
    "Sweet potato": ["SWEET POTATO"],
    "Tapioca": ["TAPIOCA"],
    "Onion": ["ONION"],
    "Tomato": ["TOMATO"],
    "Brinjal": ["BRINJAL"],
    "Chillies": ["CHILLIES", "CHILLI"],
    "Turmeric": ["TURMERIC"],
    "Coriander": ["CORIANDER"],
    "Ginger": ["GINGER"],
    "Garlic": ["GARLIC"],
    "Pepper": ["PEPPER"],
    "Cardamom": ["CARDAMOM"],
    "Tea": ["TEA"],
    "Coffee": ["COFFEE"],
    "Rubber": ["RUBBER"],
}


def semantic_columns(page, columns):
    """Only explicit supported source headers; never infer from numerical values."""
    text = re.sub(r"\s+", " ", page["text"].upper())
    crops = {
        crop
        for crop, aliases in ALIASED_CROPS.items()
        if any(re.search(r"(?<![A-Z])" + re.escape(alias) + r"(?![A-Z])", text) for alias in aliases)
    }
    if "Sweet potato" in crops:
        crops.discard("Potato")
    table = page["table"]
    mapping = {}
    if table.startswith("IV-"):
        if len(crops) != 1 or not re.search(r"IN\s+HA\b", text):
            return mapping, "ambiguous_crop_or_area_unit"
        crop = next(iter(crops))
        n = len(columns)
        if n == 9 and "KHARIF" in text and "RABI" in text:
            seasons = ["Kharif", "Rabi", "Annual total"]
        elif n == 6 and crop == "Rice" and "KAR" in text and "SAMBA" in text:
            seasons = ["Kar/Kuruvai/Sornavari", "Samba/Thaladi/Pishanam"]
        elif n == 6 and crop == "Rice" and "NAVARAI" in text and "TOTAL" in text:
            seasons = ["Navarai/Kodai", "Annual total"]
        elif n == 3:
            seasons = ["Annual total"]
        else:
            return mapping, "unsupported_or_ambiguous_season_layout"
        for i, season in enumerate(seasons):
            mapping[columns[i * 3 + 2]] = (crop, season, "area_hectares", "ha")
        return mapping, None
    # Mixed mass, bales and nuts are NOT interchangeable. Such pages are withheld.
    if re.search(r"BALE|NUTS|THOUSAND|LAKH", text):
        return mapping, "mixed_or_non_mass_units"
    metric, unit = ("reported_yield_kg_ha", "kg/ha") if table == "V-A" else ("production_tonnes", "tonnes")
    if table == "V-A" and "KG / HA" not in text and "KG/HA" not in text:
        return mapping, "unverified_yield_unit"
    if table == "V-B" and not re.search(r"IN\s+TONNES", text):
        return mapping, "unverified_production_unit"
    # Numbered cereal columns are explicitly identified in the printed forms.
    spans = {
        "Rice": (3, ["Kar/Kuruvai/Sornavari", "Samba/Thaladi/Pishanam", "Navarai/Kodai", "Annual total"])
    }
    other_spans = (
        [("Jowar", 7), ("Bajra", 10), ("Ragi", 13), ("Maize", 16)]
        if table == "V-A"
        else [("Maize", 7), ("Jowar", 10), ("Bajra", 13), ("Ragi", 16)]
    )
    spans.update({crop: (start, ["Kharif", "Rabi", "Annual total"]) for crop, start in other_spans})
    for crop, (start, seasons) in spans.items():
        if crop in crops:
            for offset, season in enumerate(seasons):
                if start + offset in columns:
                    mapping[start + offset] = (crop, season, metric, unit)
    return mapping, None if mapping else "no_verified_numbered_crop_columns"


def semantic_dataset(cells_path, pages_path, audit_path, output):
    """Join existing reviewed cell readings; no PDF extraction or model training."""
    output.mkdir(exist_ok=False)
    pages = {}
    for line in pages_path.open(encoding="utf8"):
        p = json.loads(line)
        pages[(p["report_sha256"], p["table"], str(p["pdf_page"]))] = p
    state = {}
    for line in audit_path.open(encoding="utf8"):
        r = json.loads(line)
        state[(r["report_sha256"], r["table"], str(r["pdf_page"]), str(r["column_number"]))] = r[
            "state_sum_status"
        ]
    records = {}
    conflicts = set()
    coverage = Counter()
    unresolved = Counter()
    mapped = 0
    with (
        (output / "unresolved.jsonl").open("x", encoding="utf8") as errors,
        cells_path.open(encoding="utf8", newline="") as stream,
    ):
        for key, group in groupby(
            csv.DictReader(stream), key=lambda r: (r["report_sha256"], r["table"], r["pdf_page"])
        ):
            rows = list(group)
            page = pages.get(key)
            columns = sorted({int(r["column_number"]) for r in rows})
            mapping, reason = semantic_columns(page, columns) if page else ({}, "source_page_missing")
            for row in rows:
                if row["district_number"] == "0":
                    continue
                definition = mapping.get(int(row["column_number"]))
                if not definition or row["reading_status"] != "reported" or not row["reading"]:
                    code = reason or (
                        "source_missing_or_annotation" if definition else "component_or_unmapped_column"
                    )
                    unresolved[code] += 1
                    errors.write(json.dumps({"reason": code, "cell": row}, ensure_ascii=False) + "\n")
                    continue
                crop, season, metric, unit = definition
                district = ALIASES.get(row["district_label"], row["district_label"])
                identity = (row["report_year"], row["report_sha256"], district, crop, season, metric)
                source = {
                    "table": row["table"],
                    "pdf_page": int(row["pdf_page"]),
                    "column_number": int(row["column_number"]),
                    "district_as_printed": row["district_as_printed"],
                    "boundary_reference": row["boundary_reference"],
                    "state_sum_status": state.get((*key, row["column_number"]), "not_available"),
                }
                reading = {
                    "report_year": row["report_year"],
                    "report_sha256": row["report_sha256"],
                    "district": district,
                    "crop": crop,
                    "season": season,
                    "metric": metric,
                    "unit": unit,
                    "value": row["reading"],
                    "source": source,
                    "review_status": "source_header_mapped_independent_semantic_review_pending",
                    "training_approved": False,
                }
                if identity in records and records[identity]["value"] != reading["value"]:
                    conflicts.add(identity)
                    errors.write(
                        json.dumps(
                            {
                                "reason": "conflicting_semantic_readings",
                                "previous": records[identity],
                                "incoming": reading,
                            },
                            ensure_ascii=False,
                        )
                        + "\n"
                    )
                    unresolved["conflicting_semantic_readings"] += 1
                else:
                    records[identity] = reading
                    mapped += 1
    panel = defaultdict(dict)
    with (output / "normalized-measurements.jsonl").open("x", encoding="utf8") as target:
        for key, row in sorted(records.items()):
            if key in conflicts:
                continue
            target.write(json.dumps(row, ensure_ascii=False) + "\n")
            coverage[(row["report_year"], row["crop"], row["metric"])] += 1
            panel[key[:-1]][row["metric"]] = row
    fields = [
        "state",
        "district",
        "crop",
        "season",
        "year",
        "area_hectares",
        "production_tonnes",
        "report_sha256",
        "boundary_reference",
        "review_status",
        "training_approved",
    ]
    panel_count = 0
    with (output / "candidate-apy.csv").open("x", encoding="utf8", newline="") as target:
        writer = csv.DictWriter(target, fieldnames=fields)
        writer.writeheader()
        for key, values in sorted(panel.items()):
            if not {"area_hectares", "production_tonnes"}.issubset(values):
                continue
            area, production = values["area_hectares"], values["production_tonnes"]
            if Decimal(area["value"]) <= 0 or Decimal(production["value"]) < 0:
                continue
            writer.writerow(
                dict(
                    state="Tamil Nadu",
                    district=key[2],
                    crop=key[3],
                    season=key[4],
                    year=int(key[0][:4]),
                    area_hectares=area["value"],
                    production_tonnes=production["value"],
                    report_sha256=key[1],
                    boundary_reference=area["source"]["boundary_reference"],
                    review_status="independent_headers_units_totals_boundaries_rights_review_required",
                    training_approved=False,
                )
            )
            panel_count += 1
    report = {
        "cells_sha256": sha256(cells_path.read_bytes()).hexdigest(),
        "source_pages_sha256": sha256(pages_path.read_bytes()).hexdigest(),
        "mapped_readings": mapped,
        "normalized_measurements": len(records) - len(conflicts),
        "conflicts_withheld": len(conflicts),
        "candidate_apy_rows": panel_count,
        "approved_training_records": 0,
        "unresolved": dict(unresolved),
        "coverage": [
            {"year": y, "crop": c, "metric": m, "rows": n} for (y, c, m), n in sorted(coverage.items())
        ],
        "limitations": [
            "Column mapping is a reproducible review candidate, not independent validation",
            "No allocation of old districts into split children",
            "Annual totals are not an agronomic season",
            "Nonmass and mixed production units withheld",
            "State-sum disagreement remains in source trace; matched arithmetic does not establish completeness",
            "Exact reuse rights and independent semantic/boundary approval still required",
        ],
    }
    (output / "coverage.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf8"
    )
    return {k: v for k, v in report.items() if k != "coverage"}


def yield_intervals_overlap(area, production, reported):
    """Arithmetic check conditional on nearest-last-printed-digit rounding, not agronomic validation."""
    a, p, y = map(Decimal, (area, production, reported))
    half = lambda value: Decimal(10) ** value.as_tuple().exponent / 2
    if a <= half(a) or p < 0 or y < 0:
        return False
    low = max(Decimal(0), p - half(p)) * 1000 / (a + half(a))
    high = (p + half(p)) * 1000 / (a - half(a))
    return y + half(y) >= low and y - half(y) <= high


def review_semantics(directory, output):
    """Explain candidate approval blockers with exact source links, without granting rights or training approval."""
    measurements = directory / "normalized-measurements.jsonl"
    candidates = directory / "candidate-apy.csv"
    grouped = defaultdict(dict)
    for line in measurements.open(encoding="utf8"):
        row = json.loads(line)
        key = (row["report_sha256"], row["district"], row["crop"], row["season"], row["report_year"][:4])
        grouped[key][row["metric"]] = row
    output.mkdir()
    counts = Counter()
    combinations = Counter()
    primary = Counter()
    domains = Counter()
    years = Counter()
    districts = set()
    rows = 0
    reported = 0
    overlap = 0
    duplicates = set()
    with (
        candidates.open(encoding="utf-8-sig", newline="") as source,
        (output / "candidate-review.jsonl").open("x", encoding="utf8") as target,
    ):
        for candidate in csv.DictReader(source):
            rows += 1
            key = tuple(candidate[k] for k in ("report_sha256", "district", "crop", "season", "year"))
            values = grouped.get(key, {})
            blockers = [
                "independent_printed_header_review_required",
                "exact_dataset_reuse_permission_unverified",
                "district_year_boundary_reconciliation_unverified",
            ]
            if key in duplicates:
                blockers.append("duplicate_candidate_identity")
            duplicates.add(key)
            if candidate["season"] == "Annual total":
                blockers.append("annual_total_not_a_crop_season")
            for metric, unit in [("area_hectares", "ha"), ("production_tonnes", "tonnes")]:
                value = values.get(metric)
                if not value or value["unit"] != unit or value["value"] != candidate[metric]:
                    blockers.append(metric + "_source_join_or_unit_mismatch")
                if (
                    value
                    and value["source"].get("state_sum_status") != "sum_matches_printed_state_review_roster"
                ):
                    blockers.append(metric + "_printed_state_total_not_reconciled")
            y = values.get("reported_yield_kg_ha")
            check = "not_reported"
            if y:
                reported += 1
                if y["unit"] != "kg/ha":
                    check = "unverified_yield_unit"
                    blockers.append(check)
                else:
                    matches = yield_intervals_overlap(
                        candidate["area_hectares"], candidate["production_tonnes"], y["value"]
                    )
                    overlap += int(matches)
                    check = (
                        "rounding_intervals_overlap"
                        if matches
                        else "yield_arithmetic_disagreement_requires_source_review"
                    )
                    if not matches:
                        blockers.append(check)
            # Exact overlapping reasons AND an explicitly ordered, exclusive review priority.
            reason_set = set(blockers)
            counts.update(reason_set)
            combinations[tuple(sorted(reason_set))] += 1
            invalid = any(
                "source_join_or_unit_mismatch" in r
                or r in ("duplicate_candidate_identity", "unverified_yield_unit")
                for r in reason_set
            )
            totals = any("printed_state_total_not_reconciled" in r for r in reason_set)
            arithmetic = check == "yield_arithmetic_disagreement_requires_source_review"
            main = (
                "invalid_join_unit_or_duplicate"
                if invalid
                else "arithmetic_discrepancy"
                if arithmetic
                else "unresolved_printed_totals"
                if totals
                else "annual_season_semantics"
                if candidate["season"] == "Annual total"
                else "independent_header_boundary_permission_review"
            )
            primary[main] += 1
            years[candidate["year"]] += 1
            districts.add(candidate["district"])
            domains.update(
                {
                    "arithmetic_discrepancy": int(arithmetic),
                    "printed_totals_unresolved": int(totals),
                    "annual_not_crop_season": int(candidate["season"] == "Annual total"),
                    "source_join_unit_or_duplicate": int(invalid),
                    "authorization_unverified": 1,
                    "district_boundary_unverified": 1,
                    "independent_header_review": 1,
                    "reported_yield_absent_information_only": int(y is None),
                }
            )
            target.write(
                json.dumps(
                    {
                        "candidate_row_number": rows,
                        "identity": dict(zip(("report_sha256", "district", "crop", "season", "year"), key)),
                        "source_cells": {metric: row["source"] for metric, row in values.items()},
                        "blockers": sorted(reason_set),
                        "exclusive_review_priority": main,
                        "reported_yield_check": check,
                        "training_approved": False,
                    },
                    ensure_ascii=False,
                )
                + "\n"
            )
    report = {
        "candidate_rows": rows,
        "rows_with_reported_yield": reported,
        "rounding_interval_overlap": overlap,
        "blocker_counts": dict(counts),
        "approved_training_records": 0,
        "candidate_sha256": sha256(candidates.read_bytes()).hexdigest(),
        "measurements_sha256": sha256(measurements.read_bytes()).hexdigest(),
        "limitations": [
            "No candidate training was attempted or failed: approval is intentionally withheld before training",
            "Arithmetic uses an explicitly conditional nearest-last-printed-digit rounding assumption; source rounding policy is not independently confirmed",
            "Printed state-sum match does not validate header semantics or district completeness",
            "Source identity and original district-year labels preserved; no allocation into split districts",
            "This audit grants neither scientific approval nor reuse rights",
        ],
    }
    report.update(
        exclusive_review_priority=dict(primary),
        overlapping_reason_domains=dict(domains),
        exact_reason_combinations=[
            {"reasons": list(reasons), "rows": count} for reasons, count in sorted(combinations.items())
        ],
        rows_by_year=dict(sorted(years.items())),
        district_label_count=len(districts),
        confirmed_incompatible_boundaries=None,
        confirmed_denied_permissions=None,
    )
    report["limitations"] += [
        "Exclusive categories are an ordered review priority, not a claim of disjoint underlying defects; reason domains overlap",
        "Unverified boundary compatibility and unverified rights are NOT confirmed incompatibility or denial; null means not established",
        "Absent printed yield alone does not invalidate an otherwise approved area-production row",
    ]
    assert sum(primary.values()) == rows == sum(combinations.values())
    (output / "review-summary.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    return report


def reconcile(inputs, output):
    output.mkdir()
    cells = {}
    conflicts = {}
    duplicates = 0
    for path in inputs:
        with path.open(encoding="utf8", newline="") as source:
            for row in csv.DictReader(source):
                row["district_label"] = ALIASES.get(row["district_label"], row["district_label"])
                key = tuple(row[field] for field in KEY)
                previous = cells.get(key)
                if previous:
                    if (
                        previous["reading"] != row["reading"]
                        or previous["district_label"] != row["district_label"]
                    ):
                        conflicts.setdefault(key, [previous]).append(row)
                    else:
                        duplicates += 1
                else:
                    cells[key] = row
    with (output / "cells.csv").open("x", encoding="utf8", newline="") as target:
        writer = csv.DictWriter(target, fieldnames=FIELDS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(cells[key] for key in sorted(cells) if key not in conflicts)
    with (output / "conflicts.jsonl").open("x", encoding="utf8") as target:
        for key, readings in sorted(conflicts.items()):
            target.write(json.dumps({"key": key, "readings": readings}, ensure_ascii=False) + "\n")
    report = {
        "inputs": [{"name": path.name, "sha256": sha256(path.read_bytes()).hexdigest()} for path in inputs],
        "deduplicated_cells": len(cells) - len(conflicts),
        "duplicate_readings": duplicates,
        "conflicting_cells_withheld": len(conflicts),
        "semantic_crop_season_units_boundary_review": "pending",
        "approved_training_rows": 0,
    }
    (output / "report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    print(json.dumps(report))


if __name__ == "__main__":
    import sys

    if len(sys.argv) > 1 and sys.argv[1] == "review-semantics":
        parser = argparse.ArgumentParser(description=review_semantics.__doc__)
        parser.add_argument("normalized_directory", type=Path)
        parser.add_argument("new_output", type=Path)
        args = parser.parse_args(sys.argv[2:])
        print(json.dumps(review_semantics(args.normalized_directory, args.new_output)))
        sys.exit(0)
    if len(sys.argv) > 1 and sys.argv[1] == "semantics":
        parser = argparse.ArgumentParser(description=semantic_dataset.__doc__)
        for name in ("cells", "pages", "state_audit", "new_output"):
            parser.add_argument(name, type=Path)
        args = parser.parse_args(sys.argv[2:])
        print(json.dumps(semantic_dataset(args.cells, args.pages, args.state_audit, args.new_output)))
        sys.exit(0)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("text_cells", type=Path)
    parser.add_argument("coordinate_cells", type=Path)
    parser.add_argument("new_output", type=Path)
    args = parser.parse_args()
    reconcile([args.text_cells, args.coordinate_cells], args.new_output)
