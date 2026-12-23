"""Closed research benchmark for the CC BY 4.0 UCI Rice Leaf Diseases dataset."""

import base64
import hashlib
import json
import os
import warnings
from pathlib import Path

import numpy as np
from rasterio.enums import Resampling
from rasterio.errors import NotGeoreferencedWarning, RasterioIOError
from rasterio.io import MemoryFile
from rasterio.transform import from_origin

CLASSES = ["Bacterial leaf blight", "Brown spot", "Leaf smut"]
SOURCE = "https://archive.ics.uci.edu/dataset/486/rice+leaf+diseases"
ARCHIVE_URL = "https://archive.ics.uci.edu/static/public/486/rice+leaf+diseases.zip"
LICENCE = "https://creativecommons.org/licenses/by/4.0/"
VERSION = "uci486-rgb-texture-1"
SIDE = 96
MAX_BYTES = 8 * 1024 * 1024
FEATURE_COUNT = 57


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def decode_jpeg(raw):
    if not 0 < len(raw) <= MAX_BYTES or not raw.startswith(b"\xff\xd8\xff"):
        raise ValueError("Expected a bounded JPEG")
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", NotGeoreferencedWarning)
        with MemoryFile(raw, filename="benchmark.jpg") as memory, memory.open() as image:
            if image.driver != "JPEG" or image.count != 3 or min(image.width, image.height) < 64:
                raise ValueError("Unsupported benchmark image")
            return image.read((1, 2, 3), out_shape=(3, SIDE, SIDE), resampling=Resampling.average).transpose(
                1, 2, 0
            )


def describe(pixels):
    rgb = pixels.astype(np.float64) / 255
    maximum, minimum = rgb.max(axis=2), rgb.min(axis=2)
    chroma = maximum - minimum
    # The archive uses white backgrounds. Record that domain cue independently of the features.
    foreground = (chroma > 0.08) & (maximum > 0.12)
    white = (minimum > 0.7) & (chroma < 0.14)
    if foreground.sum() < 0.025 * SIDE**2 or white.mean() < 0.15:
        return None
    luminance = rgb @ np.array([0.299, 0.587, 0.114])
    roughness = np.abs(luminance[:-1, :-1] - luminance[1:, :-1]) + np.abs(
        luminance[:-1, :-1] - luminance[:-1, 1:]
    )

    def histogram(values, size):
        counts, _ = np.histogram(values, bins=size, range=(0, 1))
        return counts / max(1, counts.sum())

    features = [histogram(rgb[..., channel][foreground], 12) for channel in range(3)]
    features += [histogram(chroma[foreground], 12), histogram(roughness[foreground[:-1, :-1]].clip(0, 1), 8)]
    return np.concatenate([*features, [foreground.mean()]])


def fingerprints(pixels):
    rgb = pixels / 255
    mask = (rgb.max(axis=2) - rgb.min(axis=2)) > 0.10
    y, x = np.where(mask)
    if len(x):
        pixels = pixels[min(y) : max(y) + 1, min(x) : max(x) + 1]
    hashes = []
    for turns in range(4):
        gray = np.rot90(pixels, turns).mean(axis=2)
        grid = gray[np.round(np.linspace(0, gray.shape[0] - 1, 8)).astype(int)][
            :, np.round(np.linspace(0, gray.shape[1] - 1, 9)).astype(int)
        ]
        for view in (grid, grid[:, ::-1]):
            hashes.append(int.from_bytes(np.packbits((view[:, 1:] > view[:, :-1]).ravel()).tobytes(), "big"))
    return hashes


def duplicate_groups(hashes, identities):
    parents = list(range(len(hashes)))

    def root(node):
        while parents[node] != node:
            node = parents[node]
        return node

    exact, near = 0, 0
    for right in range(len(hashes)):
        for left in range(right):
            if identities[left] == identities[right]:
                exact += 1
            elif min((a ^ b).bit_count() for a in hashes[left] for b in hashes[right]) <= 4:
                near += 1
            else:
                continue
            parents[root(right)] = root(left)
    return np.array([root(index) for index in range(len(hashes))]), exact, near


def score(features, model):
    mean, scale, weights, intercept, centroids = (
        np.asarray(model[key], dtype=float) for key in ("mean", "scale", "weights", "intercept", "centroids")
    )
    if (
        (mean.shape, scale.shape, weights.shape, intercept.shape, centroids.shape)
        != ((FEATURE_COUNT,), (FEATURE_COUNT,), (3, FEATURE_COUNT), (3,), (3, FEATURE_COUNT))
        or not all(np.isfinite(values).all() for values in (mean, scale, weights, intercept, centroids))
        or np.any(scale <= 0)
    ):
        raise ValueError("Invalid candidate artifact parameters")
    standardized = (features - mean) / scale
    logits = standardized @ weights.T + intercept
    logits -= np.max(logits, axis=-1, keepdims=True)
    probabilities = np.exp(logits)
    probabilities /= np.sum(probabilities, axis=-1, keepdims=True)
    distances = np.min(np.linalg.norm(standardized[..., None, :] - centroids, axis=-1), axis=-1)
    return probabilities, distances


def classify(pixels, model, crop="rice"):
    if crop != "rice":
        return {"decision": "abstained", "reason": "unsupported_crop"}
    features = describe(pixels)
    if features is None:
        return {"decision": "abstained", "reason": "image_outside_benchmark"}
    probabilities, distance = score(features, model)
    if not 0 < model["score_floor"] <= 1 or not 0 < model["distance_limit"] < float("inf"):
        raise ValueError("Invalid candidate abstention settings")
    if distance > model["distance_limit"] or probabilities.max() < model["score_floor"]:
        return {"decision": "abstained", "reason": "outside_candidate_limits"}
    return {"decision": "candidate", "label": CLASSES[int(np.argmax(probabilities))]}


def thumbnail(pixels):
    with MemoryFile(filename="preview.jpg") as memory:
        with memory.open(
            driver="JPEG", count=3, dtype="uint8", width=SIDE, height=SIDE, transform=from_origin(1, 1, 1, 1)
        ) as image:
            image.write(pixels.transpose(2, 0, 1))
        return base64.b64encode(memory.read()).decode("ascii")


def demonstration(index, *, enabled):
    unavailable = {"status": "unavailable", "reason": "research_artifact_unavailable"}
    if not enabled or not 0 <= index <= 11:
        return unavailable
    folder = Path(
        os.environ.get("RICE_RESEARCH_ARTIFACT", Path(__file__).parent / "artifacts" / "rice-research")
    )
    try:
        model_path = folder / "benchmark.json"
        if model_path.stat().st_size > 250_000:
            return unavailable
        model = json.loads(model_path.read_text(encoding="utf-8"))
        if model["version"] != VERSION or model["classes"] != CLASSES or len(model["mean"]) != FEATURE_COUNT:
            return unavailable
        sample = model["samples"][index]
        image_path = folder / f"sample-{index}.jpg"
        if image_path.stat().st_size > MAX_BYTES:
            return unavailable
        raw = image_path.read_bytes()
        if digest(raw) != sample["sha256"]:
            return unavailable
        pixels = decode_jpeg(raw)
        return {
            "status": "available",
            "scope": "research_only",
            "model": VERSION,
            "index": index,
            "total": len(model["samples"]),
            "expected": sample["label"],
            "preview_jpeg": thumbnail(pixels),
            "result": classify(pixels, model),
            "source": SOURCE,
            "licence": LICENCE,
            "evaluation": model["evaluation"],
        }
    except (OSError, KeyError, ValueError, IndexError, TypeError, RasterioIOError):
        return unavailable
