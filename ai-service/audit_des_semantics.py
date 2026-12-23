"""Audit existing reconciled cells against source totals; never extract or train.

Preserves source district-year identifiers. A state sum is meaningful only for
area/production, complete district rosters and numeric readings; yield rates are
not additive. Crop/season/unit headers remain explicitly unverified if absent.
"""

import argparse
import csv
import json
from collections import Counter, defaultdict
from decimal import Decimal
from hashlib import sha256
from pathlib import Path


def audit(cells, pages, output):
    output.mkdir(exist_ok=False)
    headers = {}
    with pages.open(encoding="utf8") as stream:
        for line in stream:
            row = json.loads(line)
            headers[(row["report_sha256"], str(row["pdf_page"]))] = row
    groups = defaultdict(list)
    with cells.open(encoding="utf8", newline="") as stream:
        for row in csv.DictReader(stream):
            groups[(row["report_sha256"], row["table"], row["pdf_page"], row["column_number"])].append(row)
    counts = Counter()
    with (output / "semantic-ledger.jsonl").open("x", encoding="utf8") as stream:
        for key, rows in sorted(groups.items()):
            source = headers.get((key[0], key[2]), {})
            districts = [r for r in rows if r["district_number"] != "0"]
            totals = [r for r in rows if r["district_number"] == "0"]
            numeric = lambda r: r["reading_status"] == "reported" and r["reading"] != ""
            total_status, discrepancy = "not_available", None
            if key[1] == "V-A":
                total_status = "not_additive_yield_rate"
            elif len(totals) == 1 and districts and all(numeric(r) for r in rows):
                # Numeric agreement is diagnostic, not proof of complete coverage.
                difference = sum((Decimal(r["reading"]) for r in districts), Decimal(0)) - Decimal(
                    totals[0]["reading"]
                )
                discrepancy = str(difference)
                total_status = (
                    "sum_matches_printed_state_review_roster"
                    if difference == 0
                    else "sum_differs_from_printed_state"
                )
            elif totals:
                total_status = "incomplete_or_annotated_readings"
            counts[total_status] += 1
            header = source.get("text", "").splitlines()[:10]
            # Area tables explicitly declare hectares only where source text says so.
            unit = (
                "hectares"
                if key[1].startswith("IV-") and any("ha." in line.lower() for line in header)
                else None
            )
            result = {
                "report_sha256": key[0],
                "table": key[1],
                "pdf_page": int(key[2]),
                "column_number": int(key[3]),
                "report_year": rows[0]["report_year"],
                "district_labels": sorted({r["district_label"] for r in districts}),
                "district_readings": len(districts),
                "state_sum_status": total_status,
                "sum_minus_printed_state": discrepancy,
                "source_header": header,
                "source_unit_hint": unit,
                "crop": "unverified_column_header",
                "season": "unverified_column_header",
                "boundary": "report_year_district_labels_not_reallocated",
                "training_approved": False,
            }
            stream.write(json.dumps(result, ensure_ascii=False) + "\n")
    report = {
        "cells_sha256": sha256(cells.read_bytes()).hexdigest(),
        "source_pages_sha256": sha256(pages.read_bytes()).hexdigest(),
        "column_groups": len(groups),
        "state_checks": dict(counts),
        "approved_training_records": 0,
        "limitations": [
            "Equal sums do not verify roster coverage or crop/season headers",
            "No disaggregation of split districts",
            "No sum of yield rates",
            "Exact-report reuse authorization still required",
        ],
    }
    (output / "report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cells", type=Path)
    parser.add_argument("raw_pages", type=Path)
    parser.add_argument("new_output", type=Path)
    args = parser.parse_args()
    print(json.dumps(audit(args.cells, args.raw_pages, args.new_output)))
