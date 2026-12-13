"""Check the local Git publication candidates without printing sensitive values."""
import argparse
from pathlib import Path
import re
import subprocess

RULES = {
    "private key": re.compile(rb"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----"),
    "provider token": re.compile(rb"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{35,}|AIza[A-Za-z0-9_-]{35}|AKIA[A-Z0-9]{16}|xox[baprs]-[A-Za-z0-9-]{20,})\b"),
    "authenticated database URL": re.compile(rb"mongodb(?:\+srv)?://[^\s/@:{}\x22\x27]+:[^\s/@{}\x22\x27]+@"),
}
PRIVATE_SUFFIXES = {".pem", ".pfx", ".p12", ".dump", ".bak", ".joblib", ".pkl", ".sqlite", ".db"}
REVIEW = {
    "PROGRESS.md": "local paths, runtime and handover details",
    "ACCEPTANCE_AUDIT.md": "local operations and acceptance details",
    "frontend/public/background.png": "asset origin and reuse review",
    "frontend/public/cinema/field.jpg": "asset origin and reuse review",
    "frontend/public/cinema/growth.jpg": "asset origin and reuse review",
    "frontend/public/cinema/harvest.jpg": "asset origin and reuse review",
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--limit-mib", type=int, default=10)
    args = parser.parse_args()
    root = Path(subprocess.check_output(["git", "rev-parse", "--show-toplevel"], text=True).strip())
    listing = subprocess.check_output(["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], cwd=root)
    files = sorted({name.decode("utf-8") for name in listing.split(b"\0") if name})
    blockers, reviews = [], []
    total = 0
    for name in files:
        path = root / name
        if path.is_symlink():
            blockers.append((name, "symbolic link requires review"))
            continue
        if not path.is_file():
            continue
        size = path.stat().st_size
        total += size
        if size > args.limit_mib * 1024**2:
            blockers.append((name, f"{size} bytes exceeds configured limit"))
        if path.suffix.lower() in PRIVATE_SUFFIXES or (
                path.name.startswith(".env") and path.name not in {".env.template", ".env.example"}):
            blockers.append((name, "private file class"))
        if name in REVIEW:
            reviews.append((name, REVIEW[name]))
        if size > args.limit_mib * 1024**2:
            continue
        data = path.read_bytes()
        if b"\0" in data:
            continue
        for category, pattern in RULES.items():
            for match in pattern.finditer(data):
                line = data.count(b"\n", 0, match.start()) + 1
                blockers.append((f"{name}:{line}", category))
    print(f"{len(files)} listed candidates, {total:,} bytes")
    for name, reason in blockers:
        print(f"BLOCK {name} ({reason})")
    for name, reason in reviews:
        print(f"REVIEW {name} ({reason})")
    print(f"{len(blockers)} automated findings; {len(reviews)} named files need human review")
    return 1 if blockers else 2 if reviews else 0


if __name__ == "__main__":
    raise SystemExit(main())
