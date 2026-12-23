"""Fit once on the frozen UCI split and compare against the existing research model."""

import argparse
import json
from collections import Counter
from pathlib import Path
from time import perf_counter

import numpy as np
from rice_research import CLASSES, SIDE, describe, digest, score
from rice_research import VERSION as BASELINE_VERSION
from scipy.ndimage import gaussian_filter
from scipy.spatial.distance import cdist
from scipy.special import softmax
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import confusion_matrix, f1_score, log_loss, precision_recall_fscore_support
from sklearn.model_selection import StratifiedGroupKFold
from train_rice_research import ARCHIVE_SHA256, SEED, acquisition, load_records

VERSION = "uci486-multiscale-texture-candidate"
LABELS = list(range(len(CLASSES)))
ABSTAIN = len(CLASSES)
CONFIGS = (("enhanced-linear", 0.3), ("enhanced-linear", 2.0), ("enhanced-rbf", 2.0), ("enhanced-rbf", 10.0))


def verified_split(path, records):
    by_name = {row[0]: i for i, row in enumerate(records)}
    partitions = json.loads(path.read_text(encoding="utf-8"))
    splits, groups, seen, seen_groups = {}, {}, set(), set()
    for part in ("train", "calibration", "test"):
        rows = partitions[part]
        indices = [by_name[row["entry"]] for row in rows]
        digests = [digest(records[index][2]) for index in indices]
        group = {row["group"] for row in rows}
        if (
            not indices
            or seen.intersection(digests)
            or seen_groups.intersection(group)
            or any(sha != row["sha256"] for sha, row in zip(digests, rows, strict=True))
        ):
            raise ValueError("Frozen split has a checksum mismatch or cohort leakage")
        splits[part] = indices
        groups[part] = [row["group"] for row in rows]
        seen.update(digests)
        seen_groups.update(group)
    return splits, groups


def enhanced(pixels, baseline):
    """Additional chromaticity and multiscale texture descriptors on the same quality-gated input."""
    rgb = pixels.astype(float) / 255
    red, green, blue = rgb.transpose(2, 0, 1)
    chroma = rgb.max(axis=2) - rgb.min(axis=2)
    mask = (chroma > 0.08) & (rgb.max(axis=2) > 0.12)
    light = rgb @ np.array([0.299, 0.587, 0.114])
    percentiles = [0.10, 0.25, 0.50, 0.75, 0.90]
    intensity = np.maximum(red + green + blue, 0.01)
    parts = [np.quantile((channel / intensity)[mask], percentiles) for channel in (red, green, blue)]
    for width in (1.0, 2.0, 4.0):
        local = light - gaussian_filter(light, width)
        parts.append(np.quantile(local[mask], percentiles))
    return np.concatenate([baseline, *parts])


def fit_basis(features, labels, kind, regularization):
    mean, scale = features.mean(axis=0), np.maximum(features.std(axis=0), 0.01)
    standardized = (features - mean) / scale
    anchors = standardized if kind == "enhanced-rbf" else np.empty((0, features.shape[1]))
    design = basis(standardized, anchors)
    estimator = LogisticRegression(
        C=regularization, class_weight="balanced", max_iter=1500, random_state=SEED
    )
    estimator.fit(design, labels)
    return {
        "mean": mean,
        "scale": scale,
        "anchors": anchors,
        "weights": estimator.coef_,
        "intercept": estimator.intercept_,
        "centroids": np.stack([standardized[labels == label].mean(axis=0) for label in LABELS]),
    }


def basis(standardized, anchors):
    if not len(anchors):
        return standardized
    return np.exp(-cdist(standardized, anchors, "sqeuclidean") / standardized.shape[1])


def evaluate_scores(features, checkpoint):
    standardized = (np.atleast_2d(features) - checkpoint["mean"]) / checkpoint["scale"]
    logits = basis(standardized, checkpoint["anchors"]) @ checkpoint["weights"].T + checkpoint["intercept"]
    return logits, cdist(standardized, checkpoint["centroids"]).min(axis=1)


def decisions(probabilities, distances, probability_floor, distance_limit):
    valid = (probabilities.max(axis=1) >= probability_floor) & (distances <= distance_limit)
    return np.where(valid, probabilities.argmax(axis=1), ABSTAIN)


def benchmark_decision(pixels, baseline, candidate, *, crop="rice"):
    simple = describe(pixels) if crop == "rice" else None
    if simple is None:
        return ABSTAIN
    if candidate is not None:
        raw, distances = evaluate_scores(enhanced(pixels, simple), candidate)
        return int(
            decisions(
                softmax(raw / candidate["temperature"], axis=1),
                distances,
                candidate["score_floor"],
                candidate["distance_limit"],
            )[0]
        )
    probabilities, distance = score(simple, baseline)
    return int(
        decisions(
            probabilities[None, :], np.array([distance]), baseline["score_floor"], baseline["distance_limit"]
        )[0]
    )


def metrics(expected, predicted):
    precision, recall, f1, support = precision_recall_fscore_support(
        expected, predicted, labels=LABELS, zero_division=0
    )
    accepted = int(np.count_nonzero(predicted != ABSTAIN))
    correct = int(np.count_nonzero(expected == predicted))
    return {
        "samples": len(expected),
        "accepted": accepted,
        "correct": correct,
        "accuracy": correct / len(expected),
        "coverage": accepted / len(expected),
        "issued_accuracy": correct / accepted if accepted else None,
        "balanced_accuracy": float(recall.mean()),
        "macro_precision": float(precision.mean()),
        "macro_recall": float(recall.mean()),
        "macro_f1": float(f1.mean()),
        "confusion": confusion_matrix(expected, predicted, labels=[*LABELS, ABSTAIN])[: len(LABELS)].tolist(),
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
    }


def run(archive, original, output):
    if output.exists():
        raise ValueError("Choose a new experiment directory")
    acquisition(archive)
    records = load_records(archive)
    splits, groups = verified_split(original / "splits.json", records)
    baseline_bytes = (original / "benchmark.json").read_bytes()
    baseline = json.loads(baseline_bytes)
    if baseline["version"] != BASELINE_VERSION or baseline["provenance"]["archive_sha256"] != ARCHIVE_SHA256:
        raise ValueError("Baseline does not match the frozen benchmark")
    labels = np.array([row[1] for row in records])
    descriptors = [describe(row[3]) for row in records]

    def eligible(part):
        return [i for i in splits[part] if descriptors[i] is not None]

    training, calibration = eligible("train"), eligible("calibration")

    def features(cohort):
        return np.stack([enhanced(records[i][3], descriptors[i]) for i in cohort])

    train_vectors = features(training)
    train_group = dict(zip(splits["train"], groups["train"], strict=True))
    cv = list(
        StratifiedGroupKFold(n_splits=3, shuffle=True, random_state=SEED).split(
            train_vectors, labels[training], [train_group[i] for i in training]
        )
    )
    candidates = []
    for kind, regularization in CONFIGS:
        scores = []
        for fit, validate in cv:
            model = fit_basis(train_vectors[fit], labels[training][fit], kind, regularization)
            logits, _ = evaluate_scores(train_vectors[validate], model)
            scores.append(
                float(
                    f1_score(
                        labels[training][validate],
                        logits.argmax(axis=1),
                        labels=LABELS,
                        average="macro",
                        zero_division=0,
                    )
                )
            )
        candidates.append({"family": kind, "C": regularization, "group_cv_macro_f1": float(np.mean(scores))})
    selected = max(candidates, key=lambda row: row["group_cv_macro_f1"])
    checkpoint = fit_basis(train_vectors, labels[training], selected["family"], selected["C"])
    logits, distance = evaluate_scores(features(calibration), checkpoint)

    def loss(temperature):
        return log_loss(labels[calibration], softmax(logits / temperature, axis=1), labels=LABELS)

    temp = min((0.75, 1.0, 1.25, 1.5, 2.0, 3.0), key=loss)
    probabilities = softmax(logits / temp, axis=1)
    right = probabilities.argmax(axis=1) == labels[calibration]
    if not right.any():
        raise ValueError("Unable to calibrate candidate on correctly classified cohort")
    floor = max(0.55, float(np.quantile(probabilities[right].max(axis=1), 0.10)))
    limit = float(np.quantile(distance[right], 0.95))
    checkpoint.update(temperature=np.array(temp), score_floor=np.array(floor), distance_limit=np.array(limit))

    # Run the frozen final comparison only after selecting the model and abstention limits.
    test = splits["test"]
    report = {
        "scope": "controlled_research_only",
        "version": VERSION,
        "archive_sha256": ARCHIVE_SHA256,
        "baseline_sha256": digest(baseline_bytes),
        "split_sha256": digest((original / "splits.json").read_bytes()),
        "classes": CLASSES,
        "confusion_columns": [*CLASSES, "Abstained"],
        "splits": {
            part: {CLASSES[label]: int(Counter(labels[cohort])[label]) for label in LABELS}
            for part, cohort in splits.items()
        },
        "training_eligible": len(training),
        "calibration_eligible": len(calibration),
        "candidates": candidates,
        "selected": selected,
        "calibration": {
            "temperature": temp,
            "uncalibrated_log_loss": loss(1.0),
            "temperature_log_loss": loss(temp),
            "score_floor": floor,
            "distance_limit": limit,
        },
    }
    fixtures = [
        np.full((SIDE, SIDE, 3), 255, dtype=np.uint8),
        np.full((SIDE, SIDE, 3), [15, 160, 15], dtype=np.uint8),
    ]
    for name, candidate in (("baseline", None), ("candidate", checkpoint)):
        prediction, latencies = [], []
        for i in test:
            start = perf_counter()
            prediction.append(benchmark_decision(records[i][3], baseline, candidate))
            latencies.append((perf_counter() - start) * 1000)
        report[name] = {
            **metrics(labels[test], np.array(prediction)),
            "p50_ms_decoded_image": float(np.median(latencies)),
            "p95_ms_decoded_image": float(np.quantile(latencies, 0.95)),
            "fixture_rejections": sum(
                benchmark_decision(image, baseline, candidate) == ABSTAIN for image in fixtures
            ),
            "unsupported_crop_rejected": benchmark_decision(
                records[test[0]][3], baseline, candidate, crop="maize"
            )
            == ABSTAIN,
        }
    output.mkdir(parents=True, exist_ok=False)
    path = output / "candidate.npz"
    np.savez_compressed(path, **checkpoint)
    report["candidate_bytes"] = path.stat().st_size
    report["baseline_bytes"] = len(baseline_bytes)
    report["candidate_sha256"] = digest(path.read_bytes())
    (output / "evaluation.json").write_text(json.dumps(report, indent=2, allow_nan=False), encoding="utf-8")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("baseline_directory", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    result = run(args.archive, args.baseline_directory, args.output)
    print(
        json.dumps(
            {
                key: result[key]
                for key in ("selected", "baseline", "candidate", "calibration", "candidate_bytes")
            },
            indent=2,
        )
    )
