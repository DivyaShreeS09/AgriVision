"""Normalize numbered DES cells for local review, retaining incompatible rows."""

import argparse
import csv
import json
import re
from collections import Counter
from decimal import Decimal
from hashlib import sha256
from pathlib import Path

DISTRICT = re.compile(r"^([1-9]\d?)\.?\s+([^\d]+?)\s+([–—.\d-].*)$")
STATE = re.compile(r"^(?:total\s+)?state(?:\s+total)?\s+([–—.\d-].*)$", re.IGNORECASE)
NUMBER = re.compile(r"(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d+)?")
MISSING = {"-", "–", "—", ".", "..", "..."}
ROW_LABEL = re.compile(r"^([1-9]\d?)\.?\s+([^\d]+?)(?:\s+Sl\.\s*No\.)?$", re.IGNORECASE)
STATE_LABEL = re.compile(r"^state(?:\s+Sl\.\s*No\.)?$", re.IGNORECASE)
ALIASES = {
    "thiruvallur": "tiruvallur",
    "thiruvannamalai": "tiruvannamalai",
    "thiruppur": "tiruppur",
    "thiruvarur": "tiruvarur",
    "pudukottai": "pudukkottai",
    "tiruchirapalli": "tiruchirappalli",
    "kanyakumari": "kanniyakumari",
    "kancheepuram": "kanchipuram",
    "kallakuruchi": "kallakurichi",
    "sivagangai": "sivaganga",
    "viluppuram": "villupuram",
    "nilgiris": "the nilgiris",
    "tirupathur": "tirupattur",
    "ramanathapura": "ramanathapuram",
    "isalem": "salem",
    "mvirudhunagar": "virudhunagar",
}
IDENTITY = ["report_year", "report_sha256", "table", "pdf_page"]
FIELDS = IDENTITY + [
    "district_number",
    "district_as_printed",
    "district_label",
    "boundary_reference",
    "column_number",
    "reading",
    "reading_status",
    "measurement_kind",
    "review_status",
]


def numbered_header(lines):
    for index, line in enumerate(lines[:28]):
        tokens = line.split()
        if len(tokens) >= 3 and tokens[:2] == ["1", "2"] and all(token.isdecimal() for token in tokens):
            columns = list(map(int, tokens[2:]))
            if columns[0] >= 3 and columns == sorted(set(columns)):
                return index, columns
    return None, []


def reassemble_split_layout(lines):
    """Join separately serialized label and number blocks only with a complete roster."""
    if "1 2" not in lines[:12]:
        return lines
    start = lines.index("1 2")
    district_rows = []
    state_line = None
    for index in range(start + 1, min(start + 60, len(lines))):
        match = ROW_LABEL.fullmatch(lines[index])
        if match:
            if int(match[1]) != len(district_rows) + 1:
                return lines
            district_rows.append(f"{match[1]} {match[2]}")
        elif STATE_LABEL.fullmatch(lines[index]):
            state_line = index
            break
    if state_line is None or not 30 <= len(district_rows) <= 38:
        return lines
    labels = district_rows + ["State"]
    candidates = []
    for index in range(state_line + 1, len(lines)):
        tokens = lines[index].split()
        if not all(token.isdecimal() for token in tokens):
            continue
        columns = list(map(int, tokens))
        if not columns or columns[0] < 3 or columns != sorted(set(columns)):
            continue
        payload = lines[index + 1 : index + 1 + len(labels)]
        if len(payload) != len(labels):
            continue
        normalized = [row.split() for row in payload]
        if any(
            not row or any(token not in MISSING and not NUMBER.fullmatch(token) for token in row)
            for row in normalized
        ):
            continue
        if any(len(row) > len(columns) for row in normalized) or not any(
            len(row) == len(columns) for row in normalized
        ):
            continue
        candidates.append(["1 2 " + lines[index], *(f"{label} {row}" for label, row in zip(labels, payload))])
    return candidates[0] if len(candidates) == 1 else lines


def parse_page(page):
    lines = [line.strip() for line in page["text"].splitlines() if line.strip()]
    lines = reassemble_split_layout(lines)
    identity = {key: page[key] for key in IDENTITY}
    heading, columns = numbered_header(lines)
    if heading is None:
        return [], [{**identity, "reason": "numbered_column_header_missing"}]
    issues, rows = [], []
    numbers = set()
    for index, line in enumerate(lines[heading + 1 :], heading + 2):
        district, state = DISTRICT.fullmatch(line), STATE.fullmatch(line)
        if district and int(district[1]) <= 38:
            key, label, tokens = int(district[1]), district[2], district[3].split()
            numbers.add(key)
        elif state:
            key, label, tokens = 0, "State", state[1].split()
        else:
            continue
        if len(tokens) != len(columns) or any(
            token not in MISSING and not NUMBER.fullmatch(token) for token in tokens
        ):
            issues.append(
                {
                    **identity,
                    "district_number": key,
                    "district_as_printed": label,
                    "extraction_line": index,
                    "reason": "ambiguous_column_alignment",
                    "columns": columns,
                    "tokens_read": len(tokens),
                }
            )
            continue
        rows.append((key, label, tokens))
    if not numbers or max(numbers) < 30:
        return [], [*issues, {**identity, "reason": "unrecognized_district_roster"}]
    if gaps := sorted(set(range(1, max(numbers) + 1)) - numbers):
        issues.append({**identity, "reason": "district_rows_not_parsed", "district_numbers": gaps})
    duplicates = {key for key, count in Counter(key for key, _, _ in rows).items() if count > 1}
    for key in sorted(duplicates):
        issues.append({**identity, "district_number": key, "reason": "duplicate_district_row"})
    cells = []
    for key, printed, tokens in rows:
        if key in duplicates:
            continue
        printed = re.sub(r"\s+Sl\.\s*No\.?(?:\s+District)?$", "", printed, flags=re.IGNORECASE).strip()
        district = " ".join(printed.casefold().split())
        for column, token in zip(columns, tokens):
            reading = None if token in MISSING else str(Decimal(token.replace(",", "")))
            cells.append(
                {
                    **identity,
                    "district_number": key,
                    "district_as_printed": printed,
                    "district_label": ALIASES.get(district, district),
                    "boundary_reference": f"{identity['report_year']}:{identity['report_sha256']}",
                    "column_number": column,
                    "reading": reading,
                    "reading_status": "explicit_missing" if reading is None else "reported",
                    "measurement_kind": {"IV-A": "area", "IV-B": "area", "V-A": "yield", "V-B": "production"}[
                        page["table"]
                    ],
                    "review_status": "units_crop_season_and_boundary_unverified",
                }
            )
    return cells, issues


def normalize(ledger, output_directory):
    output_directory.mkdir()
    issue_counts, cell_counts, page_counts = Counter(), Counter(), Counter()
    with (
        (output_directory / "cells.csv").open("x", encoding="utf-8", newline="") as values,
        (output_directory / "exceptions.jsonl").open("x", encoding="utf-8", newline="\n") as exceptions,
        ledger.open(encoding="utf-8") as source,
    ):
        writer = csv.DictWriter(values, fieldnames=FIELDS, lineterminator="\n")
        writer.writeheader()
        for line in source:
            page = json.loads(line)
            key = f"{page['report_year']}:{page['table']}"
            cells, issues = parse_page(page)
            writer.writerows(cells)
            for issue in issues:
                exceptions.write(json.dumps(issue, ensure_ascii=False) + "\n")
                issue_counts[issue["reason"]] += 1
            cell_counts[key] += len(cells)
            status = "rows_recovered" if cells else "unparsed"
            page_counts[f"{key}:{status}"] += 1
    summary = {
        "input_sha256": sha256(ledger.read_bytes()).hexdigest(),
        "pages": page_counts,
        "cells_by_report_table": cell_counts,
        "exceptions_by_type": issue_counts,
        "approved_training_rows": 0,
    }
    (output_directory / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"{sum(page_counts.values())} pages, {sum(cell_counts.values())} source cells, "
        f"{sum(issue_counts.values())} exceptions, 0 approved training rows"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ledger", type=Path)
    parser.add_argument("new_output_directory", type=Path)
    args = parser.parse_args()
    normalize(args.ledger, args.new_output_directory)
