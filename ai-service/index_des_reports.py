"""Build a local source ledger of official DES crop tables for review."""

import argparse
import json
import re
from hashlib import sha256
from pathlib import Path

from pypdfium2 import PdfDocument

SOURCE = "https://des.tn.gov.in/en/node/18"
REPORTS = {
    "2014-15": "1NOK2yBNa2GI4VjWoxOFM8fA7KMvKfUt4",
    "2015-16": "1d0-tGCusnAWeav_q2lR2eBJdN4i2e_9L",
    "2016-17": "1WA52x1cNC40k3zU6TdCYomkM6gfwsK-K",
    "2017-18": "1v8SviSYExSSZj6hO-bXstEbPXgrSp0vW",
    "2018-19": "1yl6PR6TjBEWmqpvJ99V_QlWSkTeiI4dn",
    "2020-21": "1uziOAyf-uMOZkf2BkBmc8WC7Y8wCe1m",
    "2021-22": "1HEmzglxz5wmMl_rARXzuR8U8jwCbMuyR",
    "2022-23": "1ynxfYOv25h-zIlGd8H8C_CgpBhsWck0I",
    "2023-24": "1PEwYHU3IetLDVyF0W7Zipk55WYoTKFfR",
    "2024-25": "1uONHRwuvU9-EhDGD1v0XC0OWqAVOZtV6",
}
TABLE = re.compile(r"^TABLE\s*[-–:]?\s*(IV|V)\s*[-–]?\s*([AB])\b", re.IGNORECASE)
FASLI = re.compile(r"FASLI\s*(?:YEAR)?\s*[-–—: ]*\s*(14\d{2})", re.IGNORECASE)
PAGE_YEAR = re.compile(r"\b(20\d\d)\s*[-–]\s*(20\d\d|\d\d)\b")


def crop_table(lines, year):
    """Require the printed table identifier, subject, and agricultural year."""
    head = " ".join(lines[:12]).upper()
    labels = {
        "IV-A": ("AREA UNDER FOOD CROPS", "AREA UNDER FOODCROPS"),
        "IV-B": ("AREA UNDER NON",),
        "V-A": ("AVERAGE YIELD", "YIELD RATE"),
        "V-B": ("PRODUCTION OF CROPS",),
    }
    years = {f"{start}-{end[-2:]}" for start, end in PAGE_YEAR.findall(head)}
    if year not in years:
        return None
    for line in lines[:8]:
        candidate = TABLE.match(line)
        if candidate:
            key = "-".join(candidate.groups()).upper()
            if any(label in head for label in labels[key]):
                return key
    return None


def index_report(path, year, text_stream):
    checksum = sha256(path.read_bytes()).hexdigest()
    expected_fasli = int(year[:4]) - 590
    tables = {}
    found_year = False
    with PdfDocument(path) as pdf:
        for page_number, page in enumerate(pdf, 1):
            textpage = page.get_textpage()
            try:
                content = textpage.get_text_bounded()
            finally:
                textpage.close()
                page.close()
            if page_number <= 8 and str(expected_fasli) in FASLI.findall(content):
                found_year = True
            lines = [re.sub(r"\s+", " ", line).strip() for line in content.splitlines() if line.strip()]
            table = crop_table(lines, year)
            if table is None:
                continue
            tables.setdefault(table, []).append(page_number)
            text_stream.write(
                json.dumps(
                    {
                        "report_year": year,
                        "report_sha256": checksum,
                        "pdf_page": page_number,
                        "table": table,
                        "extraction_status": "raw_pdf_text_needs_column_review",
                        "text": content,
                    },
                    ensure_ascii=False,
                )
                + "\n"
            )
        page_count = len(pdf)
    return {
        "report_year": year,
        "source_url": f"https://drive.google.com/file/d/{REPORTS[year]}/view",
        "sha256": checksum,
        "pdf_pages": page_count,
        "cover_fasli_verified": found_year,
        "tables": tables,
        "status": "source_review" if found_year and len(tables) == 4 else "incomplete_review",
        "reuse_permission": "unverified",
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf_directory", type=Path, help="Name input PDFs YYYY-YY.pdf")
    parser.add_argument("new_output_directory", type=Path)
    args = parser.parse_args()
    args.new_output_directory.mkdir()
    inventory = []
    with (args.new_output_directory / "raw-table-pages.jsonl").open(
        "x", encoding="utf-8", newline="\n"
    ) as output:
        for year, drive_id in REPORTS.items():
            path = args.pdf_directory / (year + ".pdf")
            if not path.is_file():
                inventory.append(
                    {
                        "report_year": year,
                        "status": "missing",
                        "source_url": f"https://drive.google.com/file/d/{drive_id}/view",
                    }
                )
                continue
            entry = index_report(path, year, output)
            inventory.append(entry)
            print(
                year, entry["status"], {key: len(pages) for key, pages in entry["tables"].items()}, flush=True
            )
    (args.new_output_directory / "inventory.json").write_text(
        json.dumps({"catalogue": SOURCE, "reports": inventory}, indent=2) + "\n", encoding="utf-8"
    )
