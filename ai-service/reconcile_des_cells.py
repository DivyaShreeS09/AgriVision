"""Reconcile independently recovered DES cells and isolate conflicting readings."""
import argparse
import csv
from hashlib import sha256
import json
from pathlib import Path

from normalize_des_tables import FIELDS, ALIASES

KEY = ["report_sha256", "table", "pdf_page", "district_number", "column_number"]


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
                    if previous["reading"] != row["reading"] or previous["district_label"] != row["district_label"]:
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
            target.write(json.dumps({"key":key,"readings":readings}, ensure_ascii=False) + "\n")
    report = {
        "inputs": [{"name":path.name,"sha256":sha256(path.read_bytes()).hexdigest()} for path in inputs],
        "deduplicated_cells": len(cells)-len(conflicts), "duplicate_readings":duplicates,
        "conflicting_cells_withheld":len(conflicts),
        "semantic_crop_season_units_boundary_review":"pending", "approved_training_rows":0,
    }
    (output / "report.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf8")
    print(json.dumps(report))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("text_cells",type=Path)
    parser.add_argument("coordinate_cells",type=Path)
    parser.add_argument("new_output",type=Path)
    args = parser.parse_args()
    reconcile([args.text_cells,args.coordinate_cells],args.new_output)
