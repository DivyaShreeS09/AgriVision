"""SoilGrids fine-earth fractions classified with the USDA textural triangle."""

SOURCE = "https://www.nrcs.usda.gov/sites/default/files/2022-09/field-book.pdf#page=87"


def classify_texture(properties):
    fractions = {
        p["property"]: p["mean"]
        for p in properties
        if p["property"] in {"sand", "silt", "clay"} and p["depth"] == "0-5cm" and p["unit"] == "%"
    }
    result = {
        "status": "unavailable",
        "method": "USDA fine-earth textural triangle",
        "method_url": SOURCE,
        "depth": "0-5cm",
        "limitations": "Classification uses modeled mean fractions. Individual property quantiles do not give a joint class probability.",
    }
    if len(fractions) != 3 or any(v is None or not 0 <= v <= 100 for v in fractions.values()):
        return result | {"reason": "All three SoilGrids fractions must be available as percent."}
    total = sum(fractions.values())
    if not 98 <= total <= 102:
        return result | {
            "reason": "Modeled fractions do not sum to within two percentage points of 100%.",
            "raw_percent": fractions,
        }
    sand, silt, clay = [100 * fractions[name] / total for name in ("sand", "silt", "clay")]
    if silt + 1.5 * clay < 15:
        name = "sand"
    elif silt + 2 * clay < 30:
        name = "loamy sand"
    elif (7 <= clay < 20 and sand > 52) or (clay < 7 and silt < 50):
        name = "sandy loam"
    elif 7 <= clay < 27 and 28 <= silt < 50 and sand <= 52:
        name = "loam"
    elif (silt >= 50 and 12 <= clay < 27) or (50 <= silt < 80 and clay < 12):
        name = "silt loam"
    elif silt >= 80 and clay < 12:
        name = "silt"
    elif 20 <= clay < 35 and silt < 28 and sand > 45:
        name = "sandy clay loam"
    elif 27 <= clay < 40 and 20 < sand <= 45:
        name = "clay loam"
    elif 27 <= clay < 40 and sand <= 20:
        name = "silty clay loam"
    elif clay >= 35 and sand > 45:
        name = "sandy clay"
    elif clay >= 40 and silt >= 40:
        name = "silty clay"
    else:
        name = "clay"
    return result | {
        "status": "available",
        "class": name,
        "raw_percent": fractions,
        "normalized_percent": {"sand": sand, "silt": silt, "clay": clay},
    }
