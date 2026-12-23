"""Inspect the published PlantSeg ZIP over bounded HTTPS byte ranges."""

import argparse
import csv
import io
import json
from pathlib import Path, PurePosixPath
from urllib.request import Request, urlopen
from zipfile import ZipFile

URL = "https://zenodo.org/api/records/17719108/files/plantseg.zip/content"
SIZE = 1_057_281_724
BLOCK = 256 * 1024
MAX_TRANSFER = 24 * 1024 * 1024
DATASET = "https://zenodo.org/records/17719108"
LICENCE = "https://creativecommons.org/licenses/by-nc/4.0/"
METADATA = "plantseg/Metadata.csv"


class BoundedArchive(io.RawIOBase):
    def __init__(self):
        self.position = 0
        self.transferred = 0
        self.blocks = {}

    def tell(self):
        return self.position

    def seekable(self):
        return True

    def readable(self):
        return True

    def seek(self, offset, whence=io.SEEK_SET):
        origins = {io.SEEK_SET: 0, io.SEEK_CUR: self.position, io.SEEK_END: SIZE}
        position = origins[whence] + offset
        if position < 0:
            raise ValueError("Negative archive offset")
        self.position = position
        return position

    def block(self, start):
        if start in self.blocks:
            return self.blocks[start]
        stop = min(start + BLOCK, SIZE)
        if self.transferred + stop - start > MAX_TRANSFER:
            raise ValueError("Research transfer budget exceeded")
        request = Request(URL, headers={"Range": f"bytes={start}-{stop - 1}", "Accept-Encoding": "identity"})
        with urlopen(request, timeout=15) as response:
            if (
                response.status != 206
                or response.headers.get("Content-Range") != f"bytes {start}-{stop - 1}/{SIZE}"
            ):
                raise ValueError("Provider did not return the pinned bounded byte range")
            self.transferred += stop - start
            body = response.read(stop - start + 1)
        if len(body) != stop - start:
            raise ValueError("Incomplete ZIP response")
        self.blocks[start] = body
        return body

    def read(self, size=-1):
        stop = min(self.position + size, SIZE) if size >= 0 else SIZE
        if stop - self.position > MAX_TRANSFER:
            raise ValueError("Unexpected ZIP read size")
        parts = []
        while self.position < stop:
            start = self.position // BLOCK * BLOCK
            end = min(start + BLOCK, stop)
            parts.append(self.block(start)[self.position - start : end - start])
            self.position = end
        return b"".join(parts)


def select(archive):
    from rice_research import CLASSES, digest

    rows = csv.DictReader(io.StringIO(archive.read(METADATA).decode("utf-8-sig")))
    members = {
        PurePosixPath(name).name: name
        for name in archive.namelist()
        if "/images/test/" in name and name.lower().endswith(".jpg")
    }
    known = {label.lower(): label for label in CLASSES}
    strata = {"Rice / " + label: [] for label in CLASSES}
    strata |= {"Rice / other label": [], "Maize": [], "Tomato": []}
    for row in rows:
        name, plant = row["Name"], row["Plant"].strip()
        disease = row["Disease"].strip().lower().removeprefix("rice ")
        if not row["Split"].lower().startswith("test") or row["License"] != "CC-BY-NC" or name not in members:
            continue
        if plant == "Rice":
            key = "Rice / " + known.get(disease, "other label")
        elif plant in ("Corn", "Maize", "Tomato"):
            key = "Maize" if plant in ("Corn", "Maize") else "Tomato"
        else:
            continue
        strata[key].append((members[name], row))
    sources = set()
    for key, options in strata.items():
        chosen = 0
        for member, row in sorted(
            options, key=lambda item: digest(("agri-held-out-486:" + item[0]).encode())
        ):
            source = row["URL"]
            if not source.startswith(("https://", "http://")) or source in sources:
                continue
            sources.add(source)
            yield key, member, row
            chosen += 1
            if chosen == 4:
                break


def acquire_subset(output):
    from rice_research import MAX_BYTES, digest

    output.mkdir(parents=True, exist_ok=False)
    remote, images = BoundedArchive(), []
    with ZipFile(remote) as archive:
        for index, (stratum, member, row) in enumerate(select(archive)):
            if archive.getinfo(member).file_size > MAX_BYTES:
                continue
            blob = archive.read(member)
            name = f"plantseg-{index}.jpg"
            (output / name).write_bytes(blob)
            images.append(
                {
                    "file": name,
                    "member": member,
                    "sha256": digest(blob),
                    "label": row["Disease"],
                    "crop": row["Plant"],
                    "source": row["URL"],
                    "license": row["License"],
                    "stratum": stratum,
                }
            )
    if not images:
        raise ValueError("No matching examples in the published test split")
    data = {
        "dataset": DATASET,
        "licence": LICENCE,
        "archive": URL,
        "bytes_transferred": remote.transferred,
        "selection": "Exact license and metadata Test split; four per stratum, stable salted filename hash, unique source URL.",
        "images": images,
    }
    (output / "manifest.json").write_text(json.dumps(data, indent=2), encoding="utf-8")
    print(json.dumps({"samples": len(images), "bytes_transferred": remote.transferred}))


def compare_subset(folder, original, experiment, uci):
    from collections import Counter

    import numpy as np
    from evaluate_rice_candidates import ABSTAIN, benchmark_decision
    from rice_research import CLASSES, MAX_BYTES, decode_jpeg, digest, fingerprints
    from train_rice_research import acquisition, load_records

    acquisition(uci)
    prior = load_records(uci)
    known_fingerprints = [fingerprints(row[3]) for row in prior]
    seen_digests = {digest(row[2]) for row in prior}
    baseline = json.loads((original / "benchmark.json").read_text(encoding="utf-8"))
    frozen = json.loads((experiment / "evaluation.json").read_text(encoding="utf-8"))
    model_path = experiment / "candidate.npz"
    if digest(model_path.read_bytes()) != frozen["candidate_sha256"]:
        raise ValueError("Candidate checkpoint digest mismatch")
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    if manifest["dataset"] != DATASET or manifest["licence"] != LICENCE:
        raise ValueError("Unverified field manifest")
    results, duplicate_count, unreadable = [], 0, 0
    with np.load(model_path, allow_pickle=False) as checkpoint:
        for row in manifest["images"]:
            name = row["file"]
            if PurePosixPath(name).name != name or not name.startswith("plantseg-") or "\\" in name:
                raise ValueError("Unexpected field sample path")
            path = folder / name
            if path.stat().st_size > MAX_BYTES:
                raise ValueError("Field sample too large")
            raw = path.read_bytes()
            checksum = digest(raw)
            if checksum != row["sha256"]:
                raise ValueError("Field sample digest mismatch")
            try:
                pixels = decode_jpeg(raw)
            except (ValueError, OSError):
                unreadable += 1
                continue
            hashes = fingerprints(pixels)
            if checksum in seen_digests or any(
                min((a ^ b).bit_count() for a in hashes for b in previous) <= 4
                for previous in known_fingerprints
            ):
                duplicate_count += 1
                continue
            known_fingerprints.append(hashes)
            seen_digests.add(checksum)
            expected = next(
                (i for i, label in enumerate(CLASSES) if row["stratum"] == "Rice / " + label), ABSTAIN
            )
            results.append(
                {
                    "expected": expected,
                    "stratum": row["stratum"],
                    "file": name,
                    "baseline": benchmark_decision(pixels, baseline, None),
                    "candidate": benchmark_decision(pixels, baseline, checkpoint),
                }
            )
    summary = {
        "dataset": DATASET,
        "licence": LICENCE,
        "class_order": [*CLASSES, "out_of_scope_or_abstained"],
        "intake": len(manifest["images"]),
        "duplicates_excluded": duplicate_count,
        "unreadable": unreadable,
        "evaluated_by_stratum": dict(Counter(item["stratum"] for item in results)),
        "pairs": results,
    }
    for name in ("baseline", "candidate"):
        matrix = [[0] * 4 for _ in range(4)]
        for row in results:
            matrix[row["expected"]][row[name]] += 1
        summary[name] = {
            "confusion": matrix,
            "known_correct": sum(matrix[i][i] for i in range(3)),
            "unknown_rejected": matrix[ABSTAIN][ABSTAIN],
            "unknown_total": sum(matrix[ABSTAIN]),
        }
    target = experiment / "plantseg-evaluation.json"
    with target.open("x", encoding="utf-8") as handle:
        json.dump(summary, handle, indent=2)
    print(json.dumps({key: value for key, value in summary.items() if key != "pairs"}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="operation", required=True)
    collect = commands.add_parser("acquire")
    collect.add_argument("folder", type=Path)
    compare = commands.add_parser("evaluate")
    for name in ("folder", "baseline", "experiment", "uci"):
        compare.add_argument(name, type=Path)
    args = parser.parse_args()
    if args.operation == "acquire":
        acquire_subset(args.folder)
    else:
        compare_subset(args.folder, args.baseline, args.experiment, args.uci)
