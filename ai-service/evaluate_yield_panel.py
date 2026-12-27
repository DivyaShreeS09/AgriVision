"""Test whether district crop yield can be predicted better than simple averages, and save a history summary.

Data: "ICRISAT District-Level Data", S. Mohapatra, Mendeley Data V1, CC BY 4.0,
https://doi.org/10.17632/ywp3y5j9vv.1 (560 districts, 1990-2015, exported to CSV).

    python evaluate_yield_panel.py panel.csv --report report.json --history yield-history.json
"""

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import RidgeCV
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

STATE = "Tamil Nadu"
# Sugarcane is left out: the file does not say whether its production is cane or raw sugar.
CROPS = {"rice": "RICE", "bajra": "PEARL MILLET", "groundnut": "GROUNDNUT"}
SELECTION_YEARS = (2009, 2010, 2011)
TEST_YEARS = (2012, 2013, 2014, 2015)
MINIMUM_AREA = 1.0  # thousand hectares; smaller areas give unstable reported yields
HISTORY_FROM = 2006
PAST = ["last", "mean3", "mean5", "trend5"]
SEASONS = ["Summer MAR-MAY", "Rainy JUN-SEP", "Autumn OCT-DEC"]
MEASURES = {
    "rain": "PERCIPITATION (Millimeters)",
    "tmax": "MAXIMUM TEMPERATURE (Centigrate)",
    "tmin": "MINIMUM TEMPERATURE (Centigrate)",
}
BASELINES = ("last", "mean3", "mean5")
# The file uses older district names. Names not listed here are already the current ones.
CURRENT_NAMES = {
    "Chengalpattu MGR / Kancheepuram": "Kancheepuram",
    "Chidambanar / Toothukudi": "Thoothukudi",
    "Dindigul Anna": "Dindigul",
    "Kanyakumari": "Kanniyakumari",
    "North Arcot / Vellore": "Vellore",
    "Perambular": "Perambalur",
    "Periyar (Erode)": "Erode",
    "Ramananthapuram": "Ramanathapuram",
    "Sivagangai / Pasumpon": "Sivaganga",
    "South Arcot / Cuddalore": "Cuddalore",
    "Thirunelveli": "Tirunelveli",
    "Thiruvallur": "Tiruvallur",
    "Thiruvannamalai": "Tiruvannamalai",
    "Tiruchirapalli / Trichy": "Tiruchirappalli",
    "Villupuram": "Viluppuram",
    "Virudhunagar / Kamarajar": "Virudhunagar",
}


def crop_table(panel, crop):
    """One clean row per district and year, with features that use earlier years only."""
    prefix = CROPS[crop]
    table = panel[["Dist Code", "Dist Name", "State Name", "Year"]].copy()
    table["area"] = panel[f"{prefix} AREA (1000 ha)"]
    table["production"] = panel[f"{prefix} PRODUCTION (1000 tons)"]
    table["yield"] = panel[f"{prefix} YIELD (Kg per ha)"]
    for name, column in MEASURES.items():
        for season in SEASONS:
            table[f"{name} {season}"] = panel[f"{season} {column}"]
    usable = (table["area"] >= MINIMUM_AREA) & (table["yield"] > 0)
    recomputed = 1000 * table["production"] / table["area"]
    consistent = (recomputed - table["yield"]).abs() <= 0.02 * table["yield"] + 1
    counts = {"too_small_or_empty": int((~usable).sum()), "inconsistent": int((usable & ~consistent).sum())}
    table = table[usable & consistent].sort_values(["Dist Code", "Year"])
    if table.duplicated(["Dist Code", "Year"]).any():
        raise ValueError(f"{crop}: more than one row for a district and year")
    return add_past(table), counts


def add_past(table):
    yields = table.pivot(index="Year", columns="Dist Code", values="yield")
    yields = yields.reindex(range(yields.index.min(), yields.index.max() + 1))
    earlier = yields.shift(1)
    past = {
        "last": earlier,
        "mean3": earlier.rolling(3, min_periods=2).mean(),
        "mean5": earlier.rolling(5, min_periods=3).mean(),
        "trend5": (earlier - yields.shift(5)) / 4,
    }
    for name, frame in past.items():
        table = table.merge(frame.stack().rename(name).reset_index(), on=["Year", "Dist Code"], how="left")
    return table.dropna(subset=PAST)


def candidates(weather):
    columns = PAST + ["Year"] + ([f"{m} {s}" for m in MEASURES for s in SEASONS] if weather else [])
    return {
        "ridge": (columns, make_pipeline(StandardScaler(), RidgeCV(np.logspace(-1, 4, 12)))),
        "boosted trees": (
            columns,
            HistGradientBoostingRegressor(
                loss="absolute_error", learning_rate=0.05, max_iter=250, min_samples_leaf=25, random_state=0
            ),
        ),
    }


def metrics(truth, guess):
    return {
        "mae": round(float(mean_absolute_error(truth, guess)), 1),
        "rmse": round(float(mean_squared_error(truth, guess) ** 0.5), 1),
        "r2": round(float(r2_score(truth, guess)), 3),
    }


def rolling_predictions(table, years, columns, model, left_out=frozenset()):
    """For each year, fit on earlier years only. Districts in left_out are never used for fitting."""
    parts = []
    for year in years:
        known = table[(table["Year"] < year) & ~table["Dist Code"].isin(left_out)].dropna(subset=columns)
        target = table[(table["Year"] == year) & (table["State Name"] == STATE)].dropna(subset=columns)
        if left_out:
            target = target[target["Dist Code"].isin(left_out)]
        if len(target):
            fitted = model.fit(known[columns], known["yield"])
            parts.append(target.assign(guess=fitted.predict(target[columns])))
    return pd.concat(parts) if parts else table.iloc[:0].assign(guess=[])


def evaluate(table, weather, selection_years=SELECTION_YEARS, test_years=TEST_YEARS):
    options = candidates(weather)
    selection = {
        name: metrics(rows["yield"], rows["guess"])["mae"]
        for name, (columns, model) in options.items()
        for rows in [rolling_predictions(table, selection_years, columns, model)]
    }
    chosen = min(selection, key=selection.get)
    columns, model = options[chosen]
    rows = rolling_predictions(table, test_years, columns, model)
    districts = sorted(table.loc[table["State Name"] == STATE, "Dist Code"].unique())
    folds = [frozenset(districts[start::5]) for start in range(5)]
    unseen = pd.concat([rolling_predictions(table, test_years, columns, model, fold) for fold in folds])
    baselines = {name: metrics(rows["yield"], rows[name]) for name in BASELINES}
    # The model has to beat the best simple average on the test years, not just one of them.
    baseline = min(BASELINES, key=lambda name: baselines[name]["mae"])
    errors = (rows["yield"] - rows["guess"]).abs() - (rows["yield"] - rows[baseline]).abs()
    draws = np.random.default_rng(0).choice(
        errors.groupby(rows["Dist Code"]).mean().to_numpy(), (5000, rows["Dist Code"].nunique())
    )
    interval = np.quantile(draws.mean(axis=1), [0.025, 0.975])
    return {
        "chosen": chosen,
        "selection_mae": selection,
        "test_rows": len(rows),
        "test_districts": int(rows["Dist Code"].nunique()),
        "later_years": metrics(rows["yield"], rows["guess"]),
        "later_years_unseen_districts": metrics(unseen["yield"], unseen["guess"]),
        "by_year_mae": {
            int(year): metrics(group["yield"], group["guess"])["mae"] for year, group in rows.groupby("Year")
        },
        "baselines": baselines,
        "comparison_baseline": baseline,
        "mae_change_95_percent_interval": [round(float(value), 1) for value in interval],
        "beats_baseline": bool(interval[1] < 0),
    }


def district_history(tables):
    crops = {}
    for crop, table in tables.items():
        rows = table[(table["State Name"] == STATE) & (table["Year"] >= HISTORY_FROM)]
        crops[crop] = {
            CURRENT_NAMES.get(district.strip(), district.strip()): {
                "years": len(group),
                "median": round(float(group["yield"].median())),
                "low": round(float(group["yield"].min())),
                "high": round(float(group["yield"].max())),
                "last_year": int(group["Year"].max()),
            }
            for district, group in rows.groupby("Dist Name")
            if len(group) >= 5
        }
    return {
        "source": "ICRISAT District-Level Data (S. Mohapatra, Mendeley Data V1)",
        "source_url": "https://doi.org/10.17632/ywp3y5j9vv.1",
        "license": "CC BY 4.0",
        "unit": "kg/ha",
        "period": [HISTORY_FROM, max(TEST_YEARS)],
        "crops": crops,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("panel", type=Path)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--history", type=Path, required=True)
    args = parser.parse_args()
    raw = args.panel.read_bytes()
    panel = pd.read_csv(args.panel)
    tables, crops = {}, {}
    for crop in CROPS:
        tables[crop], excluded = crop_table(panel, crop)
        crops[crop] = {
            "rows_used": len(tables[crop]),
            "rows_excluded": excluded,
            "before_season": evaluate(tables[crop], weather=False),
            "with_season_weather": evaluate(tables[crop], weather=True),
        }
    report = {
        "panel_sha256": hashlib.sha256(raw).hexdigest(),
        "state": STATE,
        "selection_years": SELECTION_YEARS,
        "test_years": TEST_YEARS,
        "unit": "kg/ha",
        "crops": crops,
    }
    args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    args.history.write_text(json.dumps(district_history(tables), indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
