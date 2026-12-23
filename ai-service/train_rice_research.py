"""Train the bounded, closed demonstration from a pinned public archive."""

import argparse
import json
from collections import Counter
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

import numpy as np
from rice_research import (
    ARCHIVE_URL,
    CLASSES,
    LICENCE,
    MAX_BYTES,
    SIDE,
    SOURCE,
    VERSION,
    classify,
    decode_jpeg,
    describe,
    digest,
    duplicate_groups,
    fingerprints,
    score,
)
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import confusion_matrix, precision_recall_fscore_support
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.preprocessing import StandardScaler

ARCHIVE_SHA256 = "39b572e6fcef37c2c6ac6be22b09e337c996ebbc86fa9ef7d5bfe3c314c69d5d"
SEED = 486


def acquisition(archive):
    if not archive.exists():
        with urlopen(ARCHIVE_URL, timeout=45) as response:
            data = response.read(45_000_001)
        if digest(data) != ARCHIVE_SHA256:
            raise ValueError("Upstream archive digest has changed")
        archive.parent.mkdir(parents=True, exist_ok=True)
        archive.write_bytes(data)
    if archive.stat().st_size > 45_000_000 or digest(archive.read_bytes()) != ARCHIVE_SHA256:
        raise ValueError("Archive digest mismatch")


def load_records(archive):
    records = []
    with ZipFile(archive) as collection:
        for entry in sorted(collection.infolist(), key=lambda item: item.filename):
            path = Path(entry.filename)
            if entry.is_dir():
                continue
            if (
                len(path.parts) != 2
                or path.parts[0] not in CLASSES
                or path.suffix.lower() != ".jpg"
                or entry.file_size > MAX_BYTES
            ):
                raise ValueError("Unexpected archive entry")
            raw = collection.read(entry)
            pixels = decode_jpeg(raw)
            records.append((entry.filename, CLASSES.index(path.parts[0]), raw, pixels))
    if Counter(row[1] for row in records) != {i: 40 for i in range(3)}:
        raise ValueError("Unexpected class coverage")
    return records


def train(archive, output):
    acquisition(archive)
    records = load_records(archive)
    labels = np.array([row[1] for row in records])
    groups, exact, near = duplicate_groups(
        [fingerprints(row[3]) for row in records], [digest(row[2]) for row in records]
    )
    conflicting = {group for group in np.unique(groups) if len(set(labels[groups == group])) > 1}
    usable = np.flatnonzero(~np.isin(groups, list(conflicting)))
    features = [describe(row[3]) for row in records]
    splitter = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=SEED)
    folds = [usable[held] for _, held in splitter.split(usable, labels[usable], groups[usable])]
    training, calibration, test = np.concatenate(folds[2:]), folds[1], folds[0]
    for cohort in (training, calibration, test):
        if set(labels[cohort]) != {0, 1, 2}:
            raise ValueError("A split lacks a class")
    fit = np.array([i for i in training if features[i] is not None])
    calibrate = np.array([i for i in calibration if features[i] is not None])
    scaler = StandardScaler()
    scaled = scaler.fit_transform(np.stack([features[i] for i in fit]))
    classifier = LogisticRegression(max_iter=1_000, random_state=SEED).fit(scaled, labels[fit])
    model = {
        "version": VERSION,
        "classes": CLASSES,
        "mean": scaler.mean_.tolist(),
        "scale": scaler.scale_.tolist(),
        "weights": classifier.coef_.tolist(),
        "intercept": classifier.intercept_.tolist(),
        "centroids": [scaled[labels[fit] == label].mean(axis=0).tolist() for label in range(3)],
    }
    probabilities, distances = score(np.stack([features[i] for i in calibrate]), model)
    correct = probabilities.argmax(axis=1) == labels[calibrate]
    if not correct.any():
        raise ValueError("Calibration set contains no correct candidate predictions")
    model["score_floor"] = max(0.55, float(np.quantile(probabilities[correct].max(axis=1), 0.10)))
    model["distance_limit"] = float(np.quantile(distances[correct], 0.95))
    predictions = [classify(records[i][3], model) for i in test]
    chosen = np.array(
        [CLASSES.index(row["label"]) if row["decision"] == "candidate" else 3 for row in predictions]
    )
    precision, recall, f1, support = precision_recall_fscore_support(
        labels[test], chosen, labels=range(3), zero_division=0
    )
    accepted = chosen != 3
    counts = confusion_matrix(labels[test], chosen, labels=[0, 1, 2, 3])[:3]
    examples = [int(i) for i in test[:12]]
    output.mkdir(parents=True, exist_ok=False)
    for slot, index in enumerate(examples):
        (output / f"sample-{slot}.jpg").write_bytes(records[index][2])
    model["samples"] = [{"label": CLASSES[labels[i]], "sha256": digest(records[i][2])} for i in examples]
    # OOD controls are fixtures, not independent field images.
    controls = {
        "blank": np.full((SIDE, SIDE, 3), 255, dtype=np.uint8),
        "unfamiliar_background": np.full((SIDE, SIDE, 3), [15, 160, 15], dtype=np.uint8),
    }
    model["evaluation"] = {
        "counts": {
            "input": len(records),
            "train": len(training),
            "train_eligible": len(fit),
            "calibration": len(calibration),
            "calibration_eligible": len(calibrate),
            "test": len(test),
        },
        "deduplication": {
            "exact_pairs": exact,
            "near_pairs": near,
            "conflicting_images": len(records) - len(usable),
            "usable_groups": len(np.unique(groups[usable])),
        },
        "rows": CLASSES,
        "columns": [*CLASSES, "Abstained"],
        "confusion": counts.tolist(),
        "per_class": [
            {
                "label": label,
                "precision": float(precision[i]),
                "recall": float(recall[i]),
                "f1": float(f1[i]),
                "support": int(support[i]),
            }
            for i, label in enumerate(CLASSES)
        ],
        "accepted": int(accepted.sum()),
        "correct": int((chosen == labels[test]).sum()),
        "baseline_correct": int((labels[test] == np.bincount(labels[fit]).argmax()).sum()),
        "ood_fixtures": {name: classify(image, model)["decision"] for name, image in controls.items()},
        "unsupported_crop_fixture": classify(records[test[0]][3], model, "maize")["decision"],
    }
    model["provenance"] = {
        "source": SOURCE,
        "licence": LICENCE,
        "archive": ARCHIVE_URL,
        "archive_sha256": ARCHIVE_SHA256,
        "seed": SEED,
        "creators": "Harshadkumar Prajapati, Jitesh P. Shah and Vipul K. Dabhi",
    }
    (output / "benchmark.json").write_text(json.dumps(model, allow_nan=False), encoding="utf-8")
    manifest = {
        name: [
            {"entry": records[i][0], "group": int(groups[i]), "sha256": digest(records[i][2])} for i in cohort
        ]
        for name, cohort in (("train", training), ("calibration", calibration), ("test", test))
    }
    (output / "splits.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(model["evaluation"], indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    options = parser.parse_args()
    train(options.archive, options.output)
