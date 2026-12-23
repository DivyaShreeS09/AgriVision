"""Train and judge a paddy disease classifier on open field photographs. Research only.

Training data: Paddy Doctor (CC BY 4.0, https://doi.org/10.21227/hz4v-af08), photographed in fields
near Tirunelveli, Tamil Nadu. Independent photographs are passed as folders named after their label.
PyTorch and torchvision are needed here only; the running service never imports this file.

    python -I train_paddy_disease.py --parquet DIR --independent NAME=DIR ... --out DIR
"""

import argparse
import hashlib
import io
import json
import time
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from pyarrow import parquet
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from torch import nn
from torchvision.models import EfficientNet_V2_S_Weights, efficientnet_v2_s
from torchvision.transforms import v2

SEED = 20261224
SIDE = 256
CROP = 224
BATCH = 24
MEAN, STD = [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]
IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png"}
# Fixed before any result was seen. A model that misses one of these stays switched off.
GATE = {"precision_per_class": 0.85, "coverage": 0.30, "unsupported_abstention": 0.90}
TARGET_SELECTIVE_ACCURACY = 0.95
SAME_SCENE = 0.95


def to_square(source):
    with Image.open(source) as image:
        return np.asarray(image.convert("RGB").resize((SIDE, SIDE), Image.Resampling.BILINEAR))


def load_training(folder, cache):
    """Decode each distinct photograph once into a file on disk, because the whole set is about 2 GB."""
    files = [parquet.ParquetFile(path) for path in sorted(Path(folder).glob("*.parquet"))]
    total = sum(file.metadata.num_rows for file in files)
    images = np.lib.format.open_memmap(cache, mode="w+", dtype=np.uint8, shape=(total, SIDE, SIDE, 3))
    labels, seen, names = [], set(), None
    for file in files:
        features = json.loads(file.schema_arrow.metadata[b"huggingface"])["info"]["features"]
        names = next(value["names"] for value in features.values() if value.get("names"))
        for batch in file.iter_batches(64):
            for row in batch.to_pylist():
                raw = row["image"]["bytes"]
                digest = hashlib.sha256(raw).digest()
                if digest in seen:
                    continue
                seen.add(digest)
                images[len(labels)] = to_square(io.BytesIO(raw))
                labels.append(row["label"])
    return images[: len(labels)], np.array(labels), total - len(labels), names


def load_folder(folder):
    images, labels = [], []
    for path in sorted(Path(folder).rglob("*")):
        if path.suffix.lower() in IMAGE_SUFFIXES:
            images.append(to_square(path))
            labels.append(path.parent.name)
    return np.stack(images), np.array(labels)


def batches(images, device, rows=None, size=BATCH * 2):
    normalise = v2.Normalize(MEAN, STD)
    rows = np.arange(len(images)) if rows is None else rows
    for start in range(0, len(rows), size):
        block = torch.from_numpy(images[rows[start : start + size]]).to(device).permute(0, 3, 1, 2)
        yield normalise(v2.functional.center_crop(block, [CROP, CROP]).float() / 255)


@torch.inference_mode()
def predict(model, images, device, rows=None):
    """Return logits and the pooled features just before the last layer."""
    model.eval()
    logits, features = [], []
    for block in batches(images, device, rows):
        with torch.autocast("cuda"):
            pooled = torch.flatten(model.avgpool(model.features(block)), 1)
            scores = model.classifier(pooled)
        logits.append(scores.float().cpu())
        features.append(nn.functional.normalize(pooled.float(), dim=1).cpu())
    return torch.cat(logits), torch.cat(features)


def similar_photo_groups(features, limit=SAME_SCENE):
    """Join photographs that look almost the same, so that one scene never sits on both sides of a split."""
    rows, columns = [], []
    for start in range(0, len(features), 1024):
        left, right = torch.nonzero(features[start : start + 1024] @ features.T > limit, as_tuple=True)
        rows.append(left.numpy() + start)
        columns.append(right.numpy())
    rows, columns = np.concatenate(rows), np.concatenate(columns)
    links = coo_matrix((np.ones(len(rows), dtype=bool), (rows, columns)), shape=(len(features),) * 2)
    return connected_components(links, directed=False)[1]


def split_groups(labels, groups, rng):
    """Give each class about 70% training, 15% validation and 15% test photographs, in whole groups."""
    part = np.empty(len(labels), dtype="U10")
    unique = rng.permutation(np.unique(groups))
    filled = {name: np.zeros(labels.max() + 1) for name in ("train", "validation", "test")}
    share = {"train": 0.70, "validation": 0.15, "test": 0.15}
    totals = np.bincount(labels)
    for group in sorted(unique, key=lambda value: -(groups == value).sum()):
        members = groups == group
        label = np.bincount(labels[members]).argmax()
        name = min(share, key=lambda key: filled[key][label] / (totals[label] * share[key]))
        part[members] = name
        filled[name] += np.bincount(labels[members], minlength=len(totals))
    return part


def train(images, labels, part, class_count, epochs, device):
    model = efficientnet_v2_s(weights=EfficientNet_V2_S_Weights.IMAGENET1K_V1)
    model.classifier[1] = nn.Linear(model.classifier[1].in_features, class_count)
    model.to(device)
    rows = np.flatnonzero(part == "train")
    counts = np.bincount(labels[rows], minlength=class_count)
    weight = torch.tensor(counts.sum() / (class_count * counts), dtype=torch.float32, device=device)
    loss_function = nn.CrossEntropyLoss(weight=weight, label_smoothing=0.05)
    optimiser = torch.optim.AdamW(model.parameters(), lr=4e-4, weight_decay=0.02)
    steps = epochs * (len(rows) // BATCH)
    schedule = torch.optim.lr_scheduler.OneCycleLR(optimiser, 4e-4, total_steps=steps, pct_start=0.2)
    scaler = torch.amp.GradScaler()
    augment = v2.Compose(
        [
            v2.RandomResizedCrop(CROP, scale=(0.35, 1.0), antialias=True),
            v2.RandomHorizontalFlip(),
            v2.RandomVerticalFlip(),
            v2.ColorJitter(0.35, 0.35, 0.35, 0.05),
            v2.RandomGrayscale(0.05),
        ]
    )
    normalise = v2.Normalize(MEAN, STD)
    rng = np.random.default_rng(SEED)
    validation = part == "validation"
    validation_rows = np.flatnonzero(validation)
    best, best_state = -1.0, None
    for epoch in range(epochs):
        model.train()
        order = rng.permutation(rows)
        for start in range(0, len(order) - BATCH + 1, BATCH):
            chosen = order[start : start + BATCH]
            block = torch.from_numpy(images[chosen]).to(device).permute(0, 3, 1, 2)
            block = normalise(augment(block).float() / 255)
            target = torch.from_numpy(labels[chosen]).to(device)
            with torch.autocast("cuda"):
                loss = loss_function(model(block), target)
            optimiser.zero_grad(set_to_none=True)
            scaler.scale(loss).backward()
            scaler.step(optimiser)
            scaler.update()
            schedule.step()
        guesses = predict(model, images, device, validation_rows)[0].argmax(1).numpy()
        score = float(np.mean(class_report(labels[validation], guesses, class_count)["f1"]))
        print(f"epoch {epoch + 1}/{epochs} validation macro-F1 {score:.4f}", flush=True)
        if score > best:
            best = score
            best_state = {key: value.detach().cpu().clone() for key, value in model.state_dict().items()}
    model.load_state_dict(best_state)
    return model


def class_report(truth, guess, count):
    confusion = np.zeros((count, count), dtype=int)
    np.add.at(confusion, (truth, guess), 1)
    hits = confusion.diagonal()
    precision = hits / np.maximum(1, confusion.sum(axis=0))
    recall = hits / np.maximum(1, confusion.sum(axis=1))
    f1 = 2 * precision * recall / np.maximum(1e-12, precision + recall)
    return {"precision": precision, "recall": recall, "f1": f1, "confusion": confusion}


def fit_temperature(logits, labels):
    grid = np.geomspace(0.25, 4, 80)
    losses = [nn.functional.cross_entropy(logits / value, labels).item() for value in grid]
    return float(grid[int(np.argmin(losses))])


def confidence_floor(confidence, correct):
    """The lowest confidence at which validation answers are right as often as the target."""
    order = np.argsort(-confidence)
    accuracy = np.cumsum(correct[order]) / np.arange(1, len(order) + 1)
    passing = np.flatnonzero(accuracy >= TARGET_SELECTIVE_ACCURACY)
    return float(confidence[order[passing[-1]]]) if len(passing) else 1.1


def neighbour_similarity(features, reference):
    return torch.cat([(block @ reference.T).topk(5, dim=1).values.mean(1) for block in features.split(1024)])


def judge(truth_names, probabilities, similarity, limits, classes):
    """Score answers and refusals on photographs, some of which may show things the model never learned."""
    confidence, guess = probabilities.max(1)
    confidence, guess = confidence.numpy(), guess.numpy()
    answered = (confidence >= limits["confidence"]) & (similarity.numpy() >= limits["similarity"])
    supported = np.isin(truth_names, classes)
    result = {"photographs": len(truth_names), "supported": int(supported.sum())}
    names = np.array(classes)[guess]
    if supported.any():
        truth = np.array([classes.index(name) for name in truth_names[supported]])
        every = class_report(truth, guess[supported], len(classes))
        present = np.unique(truth)
        result["all_answers"] = {
            "accuracy": round(float((truth == guess[supported]).mean()), 4),
            "macro_f1": round(float(every["f1"][present].mean()), 4),
            "confusion": every["confusion"][present].tolist(),
        }
        kept = answered & supported
        result["coverage"] = round(float(kept.sum() / supported.sum()), 4)
        result["selective_accuracy"] = (
            round(float((names[kept] == truth_names[kept]).mean()), 4) if kept.any() else None
        )
        result["classes"] = {}
        for index in present:
            name = classes[index]
            issued, actual = kept & (names == name), kept & (truth_names == name)
            hits = int((issued & actual).sum())
            result["classes"][name] = {
                "photographs": int((truth_names == name).sum()),
                "precision": round(float(every["precision"][index]), 4),
                "recall": round(float(every["recall"][index]), 4),
                "f1": round(float(every["f1"][index]), 4),
                "answers_issued": int(issued.sum()),
                "issued_precision": round(hits / int(issued.sum()), 4) if issued.any() else None,
                "false_positives": int(issued.sum()) - hits,
                "false_negatives": int(actual.sum()) - hits,
                "refused": int(((truth_names == name) & ~answered).sum()),
            }
    if (~supported).any():
        result["unsupported"] = {
            str(name): {
                "photographs": int((truth_names == name).sum()),
                "refused": round(float((~answered[truth_names == name]).mean()), 4),
            }
            for name in np.unique(truth_names[~supported])
        }
    return result


def passes_gate(independent):
    """Every independent set must meet the limits that were fixed before the results were known."""
    reasons = []
    for name, result in independent.items():
        for label, row in result.get("classes", {}).items():
            if (row["issued_precision"] or 0) < GATE["precision_per_class"]:
                reasons.append(f"{name}: {label} issued precision {row['issued_precision']}")
        if result.get("coverage", 1) < GATE["coverage"]:
            reasons.append(f"{name}: coverage {result['coverage']}")
        for label, row in result.get("unsupported", {}).items():
            if row["refused"] < GATE["unsupported_abstention"]:
                reasons.append(f"{name}: refused only {row['refused']} of {label}")
    return not reasons and bool(independent), reasons


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--parquet", required=True)
    parser.add_argument("--independent", action="append", default=[], metavar="NAME=DIR")
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--epochs", type=int, default=14)
    args = parser.parse_args()
    device = torch.device("cuda")
    torch.manual_seed(SEED)
    started = time.time()

    args.out.mkdir(parents=True, exist_ok=True)
    images, labels, exact_copies, classes = load_training(args.parquet, args.out / "photographs.npy")
    print(f"{len(images)} photographs, {exact_copies} exact copies removed", flush=True)

    backbone = efficientnet_v2_s(weights=EfficientNet_V2_S_Weights.IMAGENET1K_V1).to(device)
    groups = similar_photo_groups(predict(backbone, images, device)[1])
    del backbone
    part = split_groups(labels, groups, np.random.default_rng(SEED))
    print({name: int((part == name).sum()) for name in np.unique(part)}, flush=True)

    model = train(images, labels, part, len(classes), args.epochs, device)
    logits, features = predict(model, images, device)
    training, validation, test = (part == name for name in ("train", "validation", "test"))
    temperature = fit_temperature(logits[validation], torch.from_numpy(labels[validation]))
    probabilities = (logits / temperature).softmax(1)
    similarity = neighbour_similarity(features, features[training])
    confidence, guess = probabilities[validation].max(1)
    limits = {
        "confidence": confidence_floor(confidence.numpy(), guess.numpy() == labels[validation]),
        "similarity": float(np.quantile(similarity[validation].numpy(), 0.05)),
    }

    independent = {}
    for entry in args.independent:
        name, folder = entry.split("=", 1)
        photographs, truth = load_folder(folder)
        new_logits, new_features = predict(model, photographs, device)
        near = neighbour_similarity(new_features, features[training])
        independent[name] = judge(truth, (new_logits / temperature).softmax(1), near, limits, classes)
    accepted, reasons = passes_gate(independent)

    report = {
        "model": "efficientnet_v2_s, ImageNet weights, fine-tuned",
        "seed": SEED,
        "classes": {name: int((labels == index).sum()) for index, name in enumerate(classes)},
        "exact_copies_removed": exact_copies,
        "similar_photo_groups": len(np.unique(groups)),
        "split": {name: int((part == name).sum()) for name in ("train", "validation", "test")},
        "temperature": round(temperature, 4),
        "limits": limits,
        "same_source_test": judge(
            np.array(classes)[labels[test]], probabilities[test], similarity[test], limits, classes
        ),
        "independent": independent,
        "gate": GATE,
        "accepted_for_farmers": accepted,
        "gate_failures": reasons,
        "minutes": round((time.time() - started) / 60, 1),
    }
    (args.out / "evaluation.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    torch.save(
        {"state": model.state_dict(), "temperature": temperature, "limits": limits}, args.out / "model.pt"
    )
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
