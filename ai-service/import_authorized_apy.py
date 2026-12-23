"""Normalize authorized district APY CSV exports into the yield trainer contract."""

import argparse
import json
from datetime import date, datetime
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from urllib.parse import urlsplit

import numpy as np
import pandas as pd
from yield_model import COLUMNS, FEATURES, validate_csv

AREA = {"ha": 1, "hectare": 1, "hectares": 1, "thousand hectares": 1_000, "lakh hectares": 100_000}
OUTPUT = {
    "tonne": 1,
    "tonnes": 1,
    "kg": 0.001,
    "quintal": 0.1,
    "quintals": 0.1,
    "thousand tonnes": 1_000,
    "lakh tonnes": 100_000,
}
IDENTITY = FEATURES + ["year"]
MB = 1_000_000


PROVENANCE_FIELDS = (
    "publisher",
    "source_url",
    "license",
    "license_url",
    "version",
    "published_on",
    "retrieved_at",
    "sha256",
)


def checked_export(path, manifest, extra_fields=()):
    required = PROVENANCE_FIELDS + extra_fields
    if any(not isinstance(manifest.get(k), str) or not manifest[k].strip() for k in required):
        raise ValueError(
            "Publisher, release, rights and checksum provenance plus dataset-specific fields required"
        )
    for key in ("source_url", "license_url"):
        url = urlsplit(manifest[key])
        if (
            url.scheme != "https"
            or not url.hostname
            or url.username
            or url.password
            or url.query
            or url.fragment
        ):
            raise ValueError("Use public HTTPS provenance links without credentials or query parameters")
    published = date.fromisoformat(manifest["published_on"])
    retrieved = datetime.fromisoformat(manifest["retrieved_at"])
    if retrieved.tzinfo is None or published > retrieved.date():
        raise ValueError("Use an offset-aware retrieval date on or after publication")
    if path.stat().st_size > 40 * MB:
        raise ValueError("Export exceeds 40 MB")
    raw = path.read_bytes()
    if sha256(raw).hexdigest() != manifest["sha256"]:
        raise ValueError("Export checksum differs from its provenance manifest")
    table = pd.read_csv(BytesIO(raw), dtype="string", keep_default_na=False, encoding="utf-8-sig")
    return table


def mapped_labels(series, mapping):
    return series.str.strip().str.casefold().replace(mapping)


def normalize(path, manifest):
    raw = checked_export(path, manifest, ("boundary_version", "year_format"))
    if manifest["year_format"] not in {"starting_year", "YYYY-YY"}:
        raise ValueError("Declare whether years are issue start years or YYYY-YY crop years")
    # Only a reviewer can assert that a district series represents one compatible boundary.
    # Each approved district must state its own inclusive crop-year range.
    districts = manifest.get("stable_districts")
    names = FEATURES + ["year", "area", "production", "area_unit", "production_unit"]
    columns = manifest.get("columns", {})
    if not districts or any(name not in columns for name in names):
        raise ValueError("Supply an explicit column map and reviewed district coverage ranges")
    selected_columns = [columns[name] for name in names]
    if len(set(selected_columns)) != len(names) or not set(selected_columns).issubset(raw.columns):
        raise ValueError("Invalid or ambiguous source column map")
    rows = raw[selected_columns].copy()
    rows.columns = names
    aliases = manifest.get("aliases", {})
    for key in FEATURES:
        rows[key] = mapped_labels(rows[key], aliases.get(key, {}))
    years = rows["year"].str.strip()
    interval = manifest["year_format"] == "YYYY-YY"
    pattern = r"(\d{4})-(\d{2})" if interval else r"(\d{4})"
    parts = years.str.extract("^" + pattern + "$")
    rows["year"] = pd.to_numeric(parts[0], errors="coerce")
    if interval:
        rows["year"] = rows["year"].where(
            (rows["year"] + 1) % 100 == pd.to_numeric(parts[1], errors="coerce")
        )
    tamil_nadu = rows["state"] == "tamil nadu"
    eligible = pd.Series(False, index=rows.index)
    for district, bounds in districts.items():
        if len(bounds) != 2 or any(type(year) is not int for year in bounds) or bounds[0] > bounds[1]:
            raise ValueError("District coverage must use an inclusive starting-year range")
        eligible |= (rows["district"] == district) & rows["year"].between(*bounds)
    selected = rows.loc[(tamil_nadu & eligible).fillna(False)].copy()
    area_multiplier = selected["area_unit"].str.strip().str.casefold().map(AREA)
    output_multiplier = selected["production_unit"].str.strip().str.casefold().map(OUTPUT)
    selected["area_hectares"] = pd.to_numeric(selected["area"], errors="coerce") * area_multiplier
    selected["production_tonnes"] = pd.to_numeric(selected["production"], errors="coerce") * output_multiplier
    units_ok = area_multiplier.notna() & output_multiplier.notna()
    # Exclude explicit missing data, unsupported units and nonphysical values without treating them as zero.
    amount_ok = (
        np.isfinite(selected["area_hectares"])
        & np.isfinite(selected["production_tonnes"])
        & selected["area_hectares"].gt(0)
        & selected["production_tonnes"].ge(0)
    )
    normalized = selected.loc[(units_ok & amount_ok).fillna(False), COLUMNS].drop_duplicates()
    payload = normalized.sort_values(IDENTITY).to_csv(index=False).encode("utf-8")
    validated, dropped = validate_csv(payload)
    if validated.empty or dropped:
        raise ValueError("Panel is empty or has invalid identities; reconcile source and aliases")
    payload = (
        validated[COLUMNS].sort_values(IDENTITY).to_csv(index=False, lineterminator="\n").encode("utf-8")
    )
    years = sorted(map(int, validated["year"].unique()))
    return payload, {
        **{
            key: manifest[key]
            for key in (
                "publisher",
                "source_url",
                "license",
                "license_url",
                "version",
                "published_on",
                "retrieved_at",
                "boundary_version",
                "year_format",
                "stable_districts",
                "columns",
            )
        },
        "aliases": aliases,
        "raw_sha256": manifest["sha256"],
        "normalized_sha256": sha256(payload).hexdigest(),
        "input_rows": len(raw),
        "selected_rows": len(selected),
        "usable_rows": len(validated),
        "unsupported_unit_rows": int((~units_ok).sum()),
        "missing_or_invalid_amount_rows": int((units_ok & ~amount_ok.fillna(False)).sum()),
        "duplicate_rows_removed": int((units_ok & amount_ok).sum()) - len(normalized),
        "districts": sorted(validated["district"].unique()),
        "crops": sorted(validated["crop"].unique()),
        "seasons": sorted(validated["season"].unique()),
        "crop_year_start_years": years,
        "units": {"area": "hectares", "production": "tonnes", "derived_yield": "kg/ha"},
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("export", type=Path)
    cli.add_argument("manifest", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    if args.manifest.stat().st_size > MB:
        cli.error("Manifest exceeds 1 MB")
    provenance = args.output.with_suffix(".provenance.json")
    if args.output.suffix != ".csv" or args.output.exists() or provenance.exists():
        cli.error("Use an unused .csv output path")
    csv, report = normalize(args.export, json.loads(args.manifest.read_text(encoding="utf-8-sig")))
    args.output.write_bytes(csv)
    provenance.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        json.dumps(
            {key: report[key] for key in ("usable_rows", "crop_year_start_years", "normalized_sha256")}
        )
    )
