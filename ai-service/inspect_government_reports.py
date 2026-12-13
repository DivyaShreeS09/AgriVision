from pathlib import Path
import pdfplumber
import re

root = Path("artifacts/government")

for path in sorted(root.glob("*.pdf")):
    print("\nREPORT:", path.name)

    try:
        with pdfplumber.open(path) as pdf:
            print("PAGES:", len(pdf.pages))

            for i, page in enumerate(pdf.pages):
                text = page.extract_text() or ""
                normalized = re.sub(
                    r"\s+", " ", text.lower()
                )

                if (
                    "production" in normalized
                    and "district" in normalized
                    and (
                        "yield" in normalized
                        or "productivity" in normalized
                    )
                ):
                    print("Candidate page:", i + 1)
                    print(text[:350])

    except Exception as exc:
        print("ERROR:", str(exc))
