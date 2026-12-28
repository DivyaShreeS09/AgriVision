"""Train a district-level crop yield benchmark from a normalized official CSV export."""

import argparse
import hashlib
import json
import os
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

FEATURES = ["state", "district", "crop", "season"]
COLUMNS = FEATURES + ["year", "area_hectares", "production_tonnes"]
DEFAULT_ARTIFACT = Path(__file__).parent / "artifacts" / "yield-v1.json"


def group_key(row):
    return "|".join(str(row[k]).strip().casefold() for k in FEATURES)


def validate_csv(raw):
    from io import BytesIO

    table = pd.read_csv(BytesIO(raw))
    if not set(COLUMNS).issubset(table.columns):
        raise ValueError("CSV must contain " + ", ".join(COLUMNS))
    table = table[COLUMNS].copy()
    for name in FEATURES:
        table[name] = table[name].astype("string").str.strip().str.casefold()
    for name in COLUMNS[4:]:
        table[name] = pd.to_numeric(table[name], errors="coerce")
    valid = table.notna().all(axis=1) & table["year"].between(1960, datetime.now(UTC).year)
    valid &= (table["year"] % 1 == 0) & (table["area_hectares"] > 0) & (table["production_tonnes"] >= 0)
    valid &= np.isfinite(table[COLUMNS[4:]]).all(axis=1)
    for name in FEATURES:
        valid &= table[name].str.len().between(1, 100).fillna(False) & ~table[name].str.contains(
            "|", regex=False, na=True
        )
    clean = table.loc[valid].copy()
    clean["year"] = clean["year"].astype(int)
    if clean.duplicated(FEATURES + ["year"]).any():
        raise ValueError("Resolve duplicate district/crop/season/year rows and check units before training")
    clean["yield"] = 1000 * clean["production_tonnes"] / clean["area_hectares"]
    return clean, int((~valid).sum())


def fit(train):
    national = train.groupby(["crop", "season"])["yield"].median().to_dict()
    local = train.groupby(FEATURES)["yield"].agg(["median", "size"])
    groups = {"|".join(key): float(row["median"]) for key, row in local.iterrows() if row["size"] >= 3}
    baseline = {"|".join(key): float(value) for key, value in national.items()}
    return groups, baseline


def fit_ridge(train):
    # All fields are available before harvest. No current production, area or observed weather.
    features = train[FEATURES].to_dict("records")
    vectorizer = DictVectorizer()
    matrix = vectorizer.fit_transform(features)
    model = Ridge(alpha=10, solver="lsqr").fit(matrix, train["yield"])
    return {
        "intercept": float(model.intercept_),
        "weights": dict(zip(vectorizer.feature_names_, map(float, model.coef_))),
    }


def ridge_value(model, row):
    return max(
        0.0, model["intercept"] + sum(model["weights"].get(key + "=" + row[key], 0) for key in FEATURES)
    )


def score(rows, groups, baseline, ridge=None, method="district_median"):
    expected, prediction, reference, district, regression = [], [], [], [], []
    for row in rows.to_dict("records"):
        key = "|".join((row["crop"], row["season"]))
        if key not in baseline:
            continue
        reference.append(baseline[key])
        local = groups.get(group_key(row), baseline[key])
        adjusted = ridge_value(ridge, row) if ridge else local
        district.append(local)
        regression.append(adjusted)
        prediction.append(adjusted if method == "ridge" else local)
        expected.append(row["yield"])
    if len(expected) < 10:
        raise ValueError("Require at least 10 held-out labeled rows within the baseline domain")

    def metrics(values):
        return {
            "mae_kg_ha": float(mean_absolute_error(expected, values)),
            "rmse_kg_ha": float(np.sqrt(mean_squared_error(expected, values))),
            "r2": float(r2_score(expected, values)),
        }

    return {
        "samples": len(expected),
        "district_model": metrics(prediction),
        "district_median": metrics(district),
        "ridge": metrics(regression),
        "crop_season_baseline": metrics(reference),
        "district_model_abs_error_p90_kg_ha": float(
            np.quantile(np.abs(np.array(expected) - prediction), 0.9)
        ),
    }


def train(raw, source_url, license_name):
    if not source_url.startswith("https://") or not license_name.strip():
        raise ValueError("An HTTPS source and explicit dataset license are required")
    table, dropped = validate_csv(raw)
    years = sorted(table["year"].unique())
    regions = sorted((table["state"] + "|" + table["district"]).unique())
    if len(table) < 100 or len(years) < 6 or len(regions) < 5:
        raise ValueError("Require at least 100 rows, six years and five districts")
    holdout = set(regions[::5])
    region = table["state"] + "|" + table["district"]
    train_rows = table[table["year"] < years[-1]]
    selection_train = train_rows[train_rows["year"] < years[-2]]
    selection = score(
        train_rows[train_rows["year"] == years[-2]], *fit(selection_train), fit_ridge(selection_train)
    )
    method = (
        "ridge"
        if selection["ridge"]["mae_kg_ha"] < selection["district_median"]["mae_kg_ha"]
        else "district_median"
    )
    temporal = score(table[table["year"] == years[-1]], *fit(train_rows), fit_ridge(train_rows), method)
    geographic_train = train_rows.loc[~region.loc[train_rows.index].isin(holdout)]
    geographic_selection_train = geographic_train[geographic_train["year"] < years[-2]]
    geographic_selection = score(
        geographic_train[geographic_train["year"] == years[-2]],
        *fit(geographic_selection_train),
        fit_ridge(geographic_selection_train),
    )
    geo_method = (
        "ridge"
        if geographic_selection["ridge"]["mae_kg_ha"] < geographic_selection["district_median"]["mae_kg_ha"]
        else "district_median"
    )
    geographic = score(
        table[region.isin(holdout) & (table["year"] == years[-1])],
        *fit(geographic_train),
        fit_ridge(geographic_train),
        geo_method,
    )
    groups, baseline = fit(table)
    return {
        "schema": 1,
        "source": source_url,
        "license": license_name,
        "dataset_sha256": hashlib.sha256(raw).hexdigest(),
        "trained_at": datetime.now(UTC).isoformat(),
        "last_year": int(years[-1]),
        "row_count": len(table),
        "dropped_rows": dropped,
        "training_years": [int(year) for year in years],
        "temporal_training_rows": len(train_rows),
        "geographic_training_rows": len(geographic_train),
        "geographic_holdout_districts": sorted(holdout),
        "evaluation_year": int(years[-1]),
        "selection_year": int(years[-2]),
        "selection": selection,
        "method": method,
        "geographic_method": geo_method,
        "ridge_model": fit_ridge(table),
        "temporal_validation": temporal,
        "geographic_validation": geographic,
        "district_yield_kg_ha": groups,
        "crop_season_baseline_kg_ha": baseline,
    }


def artifact_path():
    return Path(os.environ.get("YIELD_MODEL_PATH") or DEFAULT_ARTIFACT)


def domain():
    try:
        path = artifact_path()
        if not path.is_file() or path.stat().st_size > 20_000_000:
            raise ValueError("Missing artifact")
        model = json.loads(path.read_text(encoding="utf-8"))
        if (
            model["schema"] != 1
            or model.get("production_release") is not True
            or not model["source"].startswith("https://")
        ):
            raise ValueError("Unsupported artifact")
        combinations = [
            dict(zip(FEATURES, key.split("|"), strict=True)) for key in sorted(model["district_yield_kg_ha"])
        ]
        return {
            "status": "available",
            "prediction_year": model["last_year"] + 1,
            "combinations": combinations,
            "source": model["source"],
            "license": model["license"],
        }
    except (OSError, KeyError, TypeError, ValueError):
        return {"status": "unavailable", "reason": "No validated historical yield artifact is installed"}


def predict(data):
    path = artifact_path()
    unavailable = {
        "status": "unavailable",
        "reason": "No validated model is available for this crop, district, season and year",
        "predicted_yield_kg": None,
    }
    try:
        if not path.is_file() or path.stat().st_size > 20_000_000:
            return unavailable
        model = json.loads(path.read_text(encoding="utf-8"))
        state, district = data.region.split("/", 1)
        key = group_key(dict(state=state, district=district, crop=data.crop_type, season=data.season))
        value = model["district_yield_kg_ha"].get(key)
        if (
            model["schema"] != 1
            or model.get("production_release") is not True
            or data.year != model["last_year"] + 1
            or value is None
            or not np.isfinite(value)
            or value < 0
        ):
            return unavailable
        if model.get("method") == "ridge":
            value = ridge_value(
                model["ridge_model"],
                dict(
                    state=state.strip().casefold(),
                    district=district.strip().casefold(),
                    crop=data.crop_type.strip().casefold(),
                    season=data.season.strip().casefold(),
                ),
            )
        return {
            "status": "available",
            "kind": "district historical yield benchmark",
            "method": model.get("method", "district_median"),
            "prediction_year": data.year,
            "license": model["license"],
            "evaluation_year": model.get("evaluation_year"),
            "yield_kg_ha": value,
            "predicted_yield_kg": value * data.area_hectares,
            "model_version": "des-district-v2-" + model["dataset_sha256"],
            "source": model["source"],
            "validation": model["temporal_validation"],
            "limitations": "District history extrapolated to the requested area. Weather and soil are not model inputs. Held-out errors describe district-level validation.",
        }
    except (OSError, ValueError, KeyError, TypeError):
        return unavailable


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--source-url", required=True)
    parser.add_argument("--license", required=True)
    parser.add_argument("--output", type=Path, default=DEFAULT_ARTIFACT)
    args = parser.parse_args()
    if args.csv.stat().st_size > 100_000_000:
        parser.error("CSV exceeds 100 MB budget")
    artifact = train(args.csv.read_bytes(), args.source_url, args.license)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.output.with_suffix(".tmp")
    temporary.write_text(json.dumps(artifact, allow_nan=False), encoding="utf-8")
    temporary.replace(args.output)
    print(
        json.dumps(
            {
                "rows": artifact["row_count"],
                "temporal": artifact["temporal_validation"],
                "geographic": artifact["geographic_validation"],
            },
            indent=2,
        )
    )
