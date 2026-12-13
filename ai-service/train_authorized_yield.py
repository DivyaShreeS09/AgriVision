"""Train a review-only yield candidate from a rights-checked, normalized panel."""
import argparse
from hashlib import sha256
import json
from pathlib import Path

from yield_model import train, validate_csv


def evaluate_candidate(panel, provenance, permission):
    digest = sha256(panel).hexdigest()
    if digest != provenance.get("normalized_sha256") or digest != permission.get("panel_sha256"):
        raise ValueError("The permission record and normalization manifest must identify this exact panel")
    if (permission.get("training_authorized") is not True or
            not isinstance(permission.get("authorization_reference"), str) or
            not permission["authorization_reference"].strip()):
        raise ValueError("Explicit training authorization and its source reference are required")
    if not provenance.get("boundary_version") or not provenance.get("stable_districts"):
        raise ValueError("A reviewed boundary version and district coverage are required")

    data, dropped = validate_csv(panel)
    if dropped or data.empty or data["year"].max() <= 2014:
        raise ValueError("Candidate input must be valid and include observations beyond the historical reference")
    for district, group in data.groupby("district"):
        bounds = provenance["stable_districts"].get(district)
        if not bounds or not group["year"].between(*bounds).all():
            raise ValueError(f"Rows exceed the reviewed stable coverage for {district}")

    candidate = train(panel, provenance["source_url"], provenance["license"])
    candidate.update({
        "status": "research_candidate",
        "production_release": False,
        "boundary_version": provenance["boundary_version"],
        "authorization_reference": permission["authorization_reference"],
        "validation_scope": "District-level chronological and geographic holdouts",
    })
    return candidate


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("normalized_csv", type=Path)
    parser.add_argument("normalization_provenance", type=Path)
    parser.add_argument("authorization_record", type=Path)
    parser.add_argument("new_candidate", type=Path)
    args = parser.parse_args()
    local_review_directory = Path(__file__).resolve().parent / ".cache"
    if not args.new_candidate.resolve().is_relative_to(local_review_directory):
        parser.error("Keep evaluation candidates under ai-service/.cache")
    artifact = evaluate_candidate(
        args.normalized_csv.read_bytes(),
        json.loads(args.normalization_provenance.read_text(encoding="utf-8-sig")),
        json.loads(args.authorization_record.read_text(encoding="utf-8-sig")),
    )
    payload = json.dumps(artifact, indent=2, allow_nan=False) + "\n"
    with args.new_candidate.open("x", encoding="utf-8") as output:
        output.write(payload)
    print(f"{artifact['row_count']} rows; candidate only; no production model was installed")
