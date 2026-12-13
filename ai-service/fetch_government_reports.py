from urllib.request import urlopen, Request
from urllib.parse import urljoin, urlparse
from html.parser import HTMLParser
from pathlib import Path
from hashlib import sha256
import json

BASE = "https://www.des.tn.gov.in/en/node/18"
ALLOWED = {"des.tn.gov.in", "www.des.tn.gov.in"}
ROOT = Path("artifacts/government")
ROOT.mkdir(parents=True, exist_ok=True)

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            href = dict(attrs).get("href")
            if href:
                self.links.append(href)

def trusted(url):
    p = urlparse(url)
    return (
        p.scheme == "https"
        and p.hostname in ALLOWED
        and p.username is None
        and p.password is None
    )

def download(url, maximum):
    if not trusted(url):
        raise ValueError("Untrusted source")

    req = Request(url, headers={
        "User-Agent": "AgriSphere-Research/1.0"
    })

    with urlopen(req, timeout=90) as response:
        if not trusted(response.geturl()):
            raise ValueError("Unexpected redirect")

        data = response.read(maximum + 1)

        if len(data) > maximum:
            raise ValueError("File too large")

        return data

parser = Links()
parser.feed(download(BASE, 5000000).decode(
    "utf-8", errors="replace"
))

urls = sorted({
    urljoin(BASE, href)
    for href in parser.links
    if trusted(urljoin(BASE, href))
    and urlparse(urljoin(BASE, href)).path.lower().endswith(".pdf")
})

manifest = []

for index, url in enumerate(urls, 1):
    try:
        raw = download(url, 100_000_000)

        if not raw.startswith(b"%PDF-"):
            raise ValueError("Not a valid PDF signature")

        name = f"des-report-{index:02d}.pdf"
        (ROOT / name).write_bytes(raw)

        record = {
            "file": name,
            "source": url,
            "bytes": len(raw),
            "sha256": sha256(raw).hexdigest()
        }

        manifest.append(record)
        print("Downloaded:", name, len(raw), "bytes")

    except Exception as exc:
        print("FAILED:", url, str(exc))

(ROOT / "manifest.json").write_text(
    json.dumps(manifest, indent=2),
    encoding="utf-8"
)

print("Reports downloaded:", len(manifest))

