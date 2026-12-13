"""Scan project source and configuration names without printing matched secret material."""
from collections import Counter
from pathlib import Path
import math
import re

ROOT=Path(__file__).resolve().parent.parent
IGNORE={".git",".next",".next-e2e","node_modules",".venv","__pycache__",".cache","artifacts"}
PATTERNS={
 "private-key":r"-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----",
 "provider-token":r"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[\w]{30,}|(?:AKIA|ASIA)[A-Z0-9]{16}|sk_live_[\w]{15,}|xox[baprs]-[\w-]{15,}|AIza[\w-]{35}|sk-proj-[\w-]{20,})\b",
 "credential-url":r"(?:mongodb(?:\+srv)?|postgres(?:ql)?|amqps?|redis|https?)://[^\s:/]+:[^\s/@]+@",
 "jwt":r"\beyJ[a-zA-Z0-9_-]{10,}\.eyJ[a-zA-Z0-9_-]{10,}\.[A-Za-z0-9_-]{15,}\b",
}
ASSIGNMENT=re.compile(r"""(?im)^[ \t]*["']?([\w.-]*(?:secret|password|passwd|smtp_pass|api_key|access_token|credential)[\w.-]*)["']?[ \t]*[:=][ \t]*["']?([^\s"'#,;]{8,})""")
SOURCE_ASSIGNMENT=re.compile(r"(?im)^[ \t]*[\w.-]*(?:secret|password|passwd|smtp_pass|api_key|access_token|credential)[\w.-]*[ \t]*[:=][ \t]*[\"\x27]([^\s\x22\x27]{16,})")
def entropy(value):
    return -sum((n/len(value))*math.log2(n/len(value)) for n in Counter(value).values())

def main():
    findings=0
    for path in walk(ROOT):
        relative=path.relative_to(ROOT)
        if path.name in {"package-lock.json","requirements.lock.txt"} or path.stat().st_size>2_000_000:
            continue
        try: text=path.read_text(encoding="utf-8")
        except (UnicodeError,OSError): continue
        if "\0" in text: continue
        kinds=set()
        for kind,pattern in PATTERNS.items():
            if re.search(pattern,text): kinds.add(kind)
        matches = [value for _,value in ASSIGNMENT.findall(text)] if path.name.startswith(".env") else SOURCE_ASSIGNMENT.findall(text)
        for value in matches:
            if len(value)>=16 and entropy(value)>=3.5 and not any(marker in value for marker in ("=>","process.env","os.getenv","example","fixture","placeholder")):
                kinds.add("high-entropy-credential-assignment")
        if kinds:
            findings+=1
            category="local configuration" if path.name.startswith(".env") and path.name not in {".env.template",".env.example"} else "review"
            print(str(relative),category,",".join(sorted(kinds)))
    print(f"Files flagged: {findings}. Output contains paths and rule names only.")
def walk(folder):
    for item in folder.iterdir():
        if item.name in IGNORE or item.is_symlink():continue
        if item.is_dir():yield from walk(item)
        elif item.is_file() and item.name!="secret_scan.py":yield item
if __name__=="__main__":main()
