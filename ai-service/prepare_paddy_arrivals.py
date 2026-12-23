"""Reproduce the public historical paddy arrivals snapshot from a pinned release."""

import argparse
import csv
import json
from datetime import date, timedelta
from hashlib import sha256
from pathlib import Path
from statistics import mean, median

from import_authorized_market import normalize_market

SOURCE = "https://mandilens.vercel.app/data/tamil-nadu/paddy-common.json"
DIGEST = "2a78ea9ce80a8d21434e6d025681855bb86420cc03dd8a1691e5e1fdaf69612b"
FIELDS = ["state", "district", "market_id", "commodity_id", "observed_date", "quantity", "unit"]


def compare_baselines(rows):
    """Score common next-day targets from the final half of each calendar span."""
    daily = {date.fromisoformat(row["observed_date"]): float(row["quantity_kg"]) / 1_000 for row in rows}
    days = sorted(daily)
    cutoff = days[0] + (days[-1] - days[0]) // 2
    results = []
    for index, day in enumerate(days):
        previous = day - timedelta(days=1)
        prior_week = day - timedelta(days=7)
        if (
            day <= cutoff
            or previous not in daily
            or prior_week not in daily
            or index < 7
            or day - days[index - 7] > timedelta(days=14)
        ):
            continue
        results.append(
            (
                daily[previous] - daily[day],
                daily[prior_week] - daily[day],
                median(daily[recent] for recent in days[index - 7 : index]) - daily[day],
            )
        )
    return {
        "holdout_start": (cutoff + timedelta(days=1)).isoformat(),
        "holdout_end": days[-1].isoformat(),
        "reported_holdout_days": sum(day > cutoff for day in days),
        "common_targets": len(results),
        "unit": "tonnes",
        "metrics": {
            name: {
                "mae": round(mean(map(abs, errors)), 3),
                "rmse": round(mean(error**2 for error in errors) ** 0.5, 3),
            }
            for name, errors in zip(("previous_day", "previous_week", "recent_median"), zip(*results))
        },
    }


def prepare(raw_path):
    raw = raw_path.read_bytes()
    if sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Unexpected source checksum. Review the new release before importing.")
    source = json.loads(raw)
    markets = {market["market_id"]: market for market in source["markets"]}
    csv_path = raw_path.with_name("paddy-arrivals-input.csv")
    with csv_path.open("w", encoding="utf-8", newline="") as output:
        writer = csv.writer(output, lineterminator="\n")
        writer.writerow(FIELDS)
        for row in source["observations"]:
            market = markets[row["market_id"]]
            writer.writerow(
                [
                    source["state"],
                    market["district"],
                    row["market_id"],
                    source["commodity"],
                    row["date"],
                    row["arrivals_tonnes"] if row["arrival_coverage"] == "complete" else None,
                    "tonnes",
                ]
            )

    normalized, report = normalize_market(
        csv_path,
        {
            "publisher": "MandiLens, from AGMARKNET (Directorate of Marketing & Inspection, Government of India)",
            "source_url": SOURCE,
            "license": "Government Open Data License – India",
            "license_url": "https://www.data.gov.in/Godl",
            "version": "MandiLens snapshot through 2026-09-28",
            "published_on": "2026-09-28",
            "retrieved_at": "2026-12-07T22:16:53+05:30",
            "sha256": sha256(csv_path.read_bytes()).hexdigest(),
            "quantity_kind": "arrivals",
            "identifier_version": "MandiLens market IDs as published",
            "row_grain": "daily_market_commodity_total",
            "columns": {field: field for field in FIELDS},
        },
    )
    csv_path.with_name("paddy-arrivals-normalized.csv").write_bytes(normalized)
    daily = list(csv.DictReader(normalized.decode("utf-8").splitlines()))
    series = []
    diagnostic = {}
    for market_id, market in sorted(markets.items()):
        rows = [row for row in daily if row["market_id"] == market_id]
        if not rows:
            continue
        diagnostic[market_id] = compare_baselines(rows)
        months = {}
        for row in rows:
            months.setdefault(row["observed_date"][:7], []).append(float(row["quantity_kg"]) / 1_000)
        series.append(
            {
                "id": market_id,
                "market": market["market"],
                "district": market["district"],
                "firstDate": rows[0]["observed_date"],
                "lastDate": rows[-1]["observed_date"],
                "reportedDays": len(rows),
                "unreportedDays": 1
                + (
                    date.fromisoformat(rows[-1]["observed_date"])
                    - date.fromisoformat(rows[0]["observed_date"])
                ).days
                - len(rows),
                "months": [
                    {"month": month, "days": len(values), "medianTonnes": round(median(values), 3)}
                    for month, values in sorted(months.items())
                ],
            }
        )
    raw_path.with_name("paddy-arrivals-evaluation.json").write_text(
        json.dumps(diagnostic, indent=2) + "\n", encoding="utf-8"
    )
    return {
        "sourceUrl": SOURCE,
        "sourceSha256": DIGEST,
        "normalizedSha256": report["normalized_sha256"],
        "licenseUrl": report["license_url"],
        "retrievedAt": report["retrieved_at"],
        "sourceThrough": report["last_observed_date"],
        "reportedDays": report["usable_rows"],
        "markets": series,
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("archive", type=Path)
    cli.add_argument("snapshot", type=Path)
    args = cli.parse_args()
    args.snapshot.write_bytes(
        (json.dumps(prepare(args.archive), ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    )
