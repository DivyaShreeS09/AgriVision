"""Validate a pinned Tamil Nadu market release and prepare its descriptive archive."""

import argparse
import csv
import json
from datetime import date
from hashlib import sha256
from pathlib import Path
from statistics import median

from import_authorized_market import normalize_market
from prepare_paddy_arrivals import FIELDS, compare_baselines

HOST = "https://mandilens.vercel.app"
MANIFEST_SHA = "c2cfdab52ccfe5e842b3e18a8a97f043c00f0c6044843a00f19c78eec9ffb8b1"


def checked_json(path, expected):
    payload = path.read_bytes()
    if sha256(payload).hexdigest() != expected:
        raise ValueError(f"Checksum mismatch for {path.name}")
    return json.loads(payload)


def prepare(directory, retrieved_at):
    manifest = checked_json(directory / "manifest.json", MANIFEST_SHA)
    source = manifest["source"]
    partitions = [part for part in manifest["partitions"] if part["stateSlug"] == "tamil-nadu"]
    markets = {}
    prices = {}
    arrivals_input = directory / "tamil-nadu-arrivals-input.csv"
    with arrivals_input.open("w", newline="", encoding="utf-8") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(FIELDS)
        for part in partitions:
            slug = part["commoditySlug"]
            if part["url"] != f"/data/tamil-nadu/{slug}.json":
                raise ValueError("Unexpected Tamil Nadu partition path")
            data = checked_json(directory / f"{slug}.json", part["sha256"])
            if data["state"] != "Tamil Nadu" or data["commodity"] != part["commodity"]:
                raise ValueError(f"Partition identity mismatch for {slug}")
            if len(data["observations"]) != part["observationCount"]:
                raise ValueError(f"Partition count mismatch for {slug}")
            scoped_markets = {row["market_id"]: row for row in data["markets"]}
            for row in data["observations"]:
                market_id, day = row["market_id"], row["date"]
                market = scoped_markets[market_id]
                labels = (market["market"], market["district"])
                if markets.setdefault(market_id, labels) != labels:
                    raise ValueError(f"Inconsistent market identity {market_id}")
                key = (slug, market_id)
                by_day = prices.setdefault(key, {})
                low, value, high = (
                    row[field] for field in ("min_price", "representative_price", "max_price")
                )
                if day in by_day or not 0 < low <= value <= high < float("inf"):
                    raise ValueError(f"Invalid or duplicate price for {key} on {day}")
                by_day[day] = value
                writer.writerow(
                    [
                        "Tamil Nadu",
                        market["district"],
                        market_id,
                        slug,
                        day,
                        row["arrivals_tonnes"] if row["arrival_coverage"] == "complete" else None,
                        "tonnes",
                    ]
                )

    normalized, report = normalize_market(
        arrivals_input,
        {
            "publisher": source["provider"],
            "source_url": HOST + "/data/manifest.json",
            "license": source["license"],
            "license_url": source["licenseUrl"],
            "version": "MandiLens archive through 2026-09-28",
            "published_on": "2026-09-28",
            "retrieved_at": retrieved_at,
            "sha256": sha256(arrivals_input.read_bytes()).hexdigest(),
            "quantity_kind": "arrivals",
            "identifier_version": "MandiLens market identifiers",
            "row_grain": "daily_market_commodity_total",
            "columns": {field: field for field in FIELDS},
        },
    )
    (directory / "tamil-nadu-arrivals-normalized.csv").write_bytes(normalized)
    arrivals_by_series = {}
    for row in csv.DictReader(normalized.decode("utf-8").splitlines()):
        arrivals_by_series.setdefault((row["commodity_id"], row["market_id"]), []).append(row)

    commodities = []
    evaluation = {}
    for part in partitions:
        slug = part["commoditySlug"]
        series = []
        evaluation[slug] = {}
        for (commodity, market_id), values in sorted(prices.items()):
            if commodity != slug:
                continue
            days = sorted(values)
            months = {}
            for day in days:
                months.setdefault(day[:7], [[], []])[0].append(values[day])
            arrivals = arrivals_by_series.get((slug, market_id), [])
            if arrivals:
                evaluation[slug][market_id] = compare_baselines(arrivals)
            for row in arrivals:
                months[row["observed_date"][:7]][1].append(float(row["quantity_kg"]) / 1000)
            market, district = markets[market_id]
            series.append(
                {
                    "id": market_id,
                    "market": market,
                    "district": district,
                    "firstDate": days[0],
                    "lastDate": days[-1],
                    "reportedDays": len(days),
                    "arrivalDays": len(arrivals),
                    "unreportedDays": 1
                    + (date.fromisoformat(days[-1]) - date.fromisoformat(days[0])).days
                    - len(days),
                    "months": [
                        {
                            "month": month,
                            "days": len(quantities),
                            "priceDays": len(quotes),
                            "medianTonnes": round(median(quantities), 3) if quantities else None,
                            "medianPrice": round(median(quotes), 2),
                        }
                        for month, (quotes, quantities) in sorted(months.items())
                    ],
                }
            )
        commodities.append(
            {"id": slug, "name": part["commodity"], "sha256": part["sha256"], "markets": series}
        )
    (directory / "tamil-nadu-arrivals-evaluation.json").write_text(
        json.dumps(evaluation, indent=2), encoding="utf-8"
    )
    return {
        "sourceUrl": HOST + "/data",
        "manifestSha256": MANIFEST_SHA,
        "licenseUrl": source["licenseUrl"],
        "normalizedSha256": report["normalized_sha256"],
        "retrievedAt": retrieved_at,
        "sourceThrough": max(part["dateRange"][1] for part in partitions),
        "reportedDays": len(prices) and sum(map(len, prices.values())),
        "arrivalDays": report["usable_rows"],
        "marketCount": len(markets),
        "districtCount": len({district for _, district in markets.values()}),
        "commodities": commodities,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("--retrieved-at", required=True)
    args = parser.parse_args()
    snapshot = prepare(args.directory, args.retrieved_at)
    args.snapshot.write_text(
        json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n"
    )
