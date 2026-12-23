"""Select Tamil Nadu crops from the FAO EcoCrop database export (EcoCrop_DB.csv).

python prepare_crop_requirements.py EcoCrop_DB.csv ../backend/data/crop-requirements.json
"""

import csv
import hashlib
import io
import json
import sys
from pathlib import Path

# EcoPortCode: (key, Tamil name, rotation group)
CROPS = {
    8143: ("rice", "நெல்", "cereal"),
    2175: ("maize", "மக்காச்சோளம்", "cereal"),
    48747: ("sorghum", "சோளம்", "cereal"),
    8418: ("bajra", "கம்பு", "cereal"),
    5657: ("ragi", "கேழ்வரகு", "cereal"),
    2199: ("groundnut", "நிலக்கடலை", "legume"),
    2149: ("blackgram", "உளுந்து", "legume"),
    2150: ("greengram", "பாசிப்பயறு", "legume"),
    576: ("redgram", "துவரை", "legume"),
    1937: ("sesame", "எள்", "other"),
    1191: ("sunflower", "சூரியகாந்தி", "other"),
    1160: ("cotton", "பருத்தி", "other"),
    1884: ("sugarcane", "கரும்பு", "other"),
    1379: ("tomato", "தக்காளி", "other"),
    1965: ("brinjal", "கத்தரி", "other"),
    618: ("chilli", "மிளகாய்", "other"),
    289: ("okra", "வெண்டை", "other"),
    551: ("onion", "வெங்காயம்", "other"),
    828: ("turmeric", "மஞ்சள்", "other"),
    1420: ("tapioca", "மரவள்ளி", "other"),
    7849: ("banana", "வாழை", "other"),
    744: ("coconut", "தென்னை", "other"),
}
LIMITS = {
    "temperature_c": ("TMIN", "TOPMN", "TOPMX", "TMAX"),
    "rainfall_mm": ("RMIN", "ROPMN", "ROPMX", "RMAX"),
    "ph": ("PHMIN", "PHOPMN", "PHOPMX", "PHMAX"),
}


def select(raw):
    rows = {int(r["EcoPortCode"]): r for r in csv.DictReader(io.StringIO(raw.decode("latin-1")))}
    crops = []
    for code, (key, tamil, group) in CROPS.items():
        row = rows[code]
        limits = {name: [float(row[c]) for c in columns] for name, columns in LIMITS.items()}
        days = [int(row["GMIN"]), int(row["GMAX"])]
        if any(v != sorted(v) for v in limits.values()) or not 0 < days[0] <= days[1] <= 365:
            raise ValueError(f"Inconsistent EcoCrop limits: {key}")
        crops.append(
            {
                "key": key,
                "tamil": tamil,
                "group": group,
                "ecoport_code": code,
                "scientific_name": row["ScientificName"],
                "family": row["FAMNAME"].split(":")[-1],
                "growth_days": days,
                **limits,
            }
        )
    return {
        "source": "FAO EcoCrop crop environmental requirements",
        "source_url": "https://gaez.fao.org/pages/ecocrop",
        "retrieved_from": "https://github.com/OpenCLIM/ecocrop/blob/main/EcoCrop_DB.csv",
        "retrieved_on": "2026-12-22",
        "raw_sha256": hashlib.sha256(raw).hexdigest(),
        "units": {"temperature_c": "mean degC", "rainfall_mm": "mm", "ph": "pH"},
        "order": ["absolute minimum", "optimal minimum", "optimal maximum", "absolute maximum"],
        "crops": crops,
    }


if __name__ == "__main__":
    result = select(Path(sys.argv[1]).read_bytes())
    Path(sys.argv[2]).write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    print(len(result["crops"]), "crops")
