"""Normalize one authorized Tamil Nadu daily market quantity export."""

import argparse
import json
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from pathlib import Path

import numpy as np
import pandas as pd
from import_authorized_apy import MB, PROVENANCE_FIELDS, checked_export

KEY = ["state", "district", "market_id", "commodity_id", "observed_date"]
KINDS = {"arrivals", "traded"}
TO_KG = {
    "kg": 1,
    "kilogram": 1,
    "kilograms": 1,
    "quintal": 100,
    "quintals": 100,
    "tonne": 1000,
    "tonnes": 1000,
}


def normalize_market(path, manifest):
    raw = checked_export(path, manifest, ("quantity_kind", "identifier_version", "row_grain"))
    kind = manifest["quantity_kind"]
    if kind not in KINDS or manifest["row_grain"] != "daily_market_commodity_total":
        raise ValueError("Declare either arrivals or traded and a daily market/commodity total grain")
    columns = manifest.get("columns", {})
    fields = KEY + ["quantity", "unit"]
    selected = [columns.get(field) for field in fields]
    if len(set(selected)) != len(fields) or not set(selected).issubset(raw.columns):
        raise ValueError("Supply an unambiguous source column map")
    rows = raw[selected].copy()
    rows.columns = fields
    rows = rows.apply(lambda col: col.str.strip())
    rows = rows.loc[rows["state"].str.casefold() == "tamil nadu"].copy()
    rows["state"] = "Tamil Nadu"
    rows["district"] = rows["district"].str.casefold()

    observed = rows["observed_date"]
    india_time = timezone(timedelta(hours=5, minutes=30))
    latest = datetime.fromisoformat(manifest["retrieved_at"]).astimezone(india_time).date()
    valid_date = (
        observed.str.fullmatch(r"\d{4}-\d{2}-\d{2}")
        & pd.to_datetime(observed, format="%Y-%m-%d", errors="coerce").notna()
        & (observed <= latest.isoformat())
    )
    valid_id = (
        rows[["district", "market_id", "commodity_id"]]
        .apply(
            lambda col: col.str.fullmatch(r"[^\x00-\x1f]{1,120}") & ~col.str.startswith(("=", "+", "-", "@"))
        )
        .all(axis=1)
    )
    if not (valid_date & valid_id).all():
        raise ValueError("Invalid or future market date, district or identifier")
    amounts = pd.to_numeric(rows["quantity"], errors="coerce")
    multiplier = rows["unit"].str.casefold().map(TO_KG)
    rows["quantity_kg"] = amounts * multiplier
    missing = rows["quantity"].eq("")
    valid_amount = multiplier.notna() & np.isfinite(rows["quantity_kg"]) & amounts.ge(0)
    if not (missing | valid_amount.fillna(False)).all():
        raise ValueError("Unknown quantity unit, invalid quantity or negative quantity")
    known = rows.loc[~missing, KEY + ["quantity_kg"]].drop_duplicates()
    if known.empty or known.duplicated(KEY).any():
        raise ValueError("No usable quantity records or conflicting daily totals")
    known["quantity_kind"] = kind
    payload = known.sort_values(KEY).to_csv(index=False, lineterminator="\n").encode("utf-8")
    report = {field: manifest[field] for field in PROVENANCE_FIELDS if field != "sha256"}
    report.update(
        raw_sha256=manifest["sha256"],
        normalized_sha256=sha256(payload).hexdigest(),
        identifier_version=manifest["identifier_version"],
        row_grain=manifest["row_grain"],
        columns=columns,
        quantity_kind=kind,
        quantity_unit="kg",
        calendar_timezone="Asia/Kolkata",
        input_rows=len(raw),
        outside_tamil_nadu_rows=len(raw) - len(rows),
        missing_quantity_rows=int(missing.sum()),
        duplicates_removed=int((~missing).sum()) - len(known),
        usable_rows=len(known),
        first_observed_date=known["observed_date"].min(),
        last_observed_date=known["observed_date"].max(),
        districts=sorted(known["district"].unique()),
        markets=known["market_id"].nunique(),
        commodities=known["commodity_id"].nunique(),
    )
    return payload, report


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("export", type=Path)
    cli.add_argument("manifest", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    sidecar = args.output.with_suffix(".provenance.json")
    if args.manifest.stat().st_size > MB or args.output.suffix != ".csv":
        cli.error("Use a manifest no larger than 1 MB and an unused .csv output")
    payload, report = normalize_market(args.export, json.loads(args.manifest.read_text(encoding="utf-8-sig")))
    # Reserve both paths exclusively so concurrent imports cannot overwrite either output.
    with args.output.open("xb") as output:
        try:
            with sidecar.open("x", encoding="utf-8") as provenance:
                provenance.write(json.dumps(report, ensure_ascii=False, indent=2))
                output.write(payload)
        except FileExistsError:
            output.close()
            args.output.unlink()
            raise
    print(json.dumps({key: report[key] for key in ("usable_rows", "quantity_kind", "normalized_sha256")}))
