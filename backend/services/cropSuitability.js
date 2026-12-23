const reference = require("../data/crop-requirements.json");
const { normalizeCrop } = require("./cropWater");
const aliases = {
  cumbu: "bajra",
  "black gram": "blackgram",
  urad: "blackgram",
  "green gram": "greengram",
  moong: "greengram",
  "red gram": "redgram",
  "pigeon pea": "redgram",
  gingelly: "sesame",
  cassava: "tapioca",
  "finger millet": "ragi",
  chilies: "chilli",
  chili: "chilli",
  "ladies finger": "okra",
  bhendi: "okra",
  plantain: "banana",
};
const requirement = (name) => {
  const key = normalizeCrop(name);
  return reference.crops.find((c) => c.key === (aliases[key] || key) || c.tamil === String(name).trim());
};
const days = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const round = (v) => Math.round(v * 10) / 10;
// 0 at or beyond the absolute limits, 100 inside the optimal range, linear between.
function score(value, [min, low, high, max]) {
  if (!Number.isFinite(value)) return null;
  if (value >= low && value <= high) return 100;
  if (value <= min || value >= max) return 0;
  return Math.round(100 * (value < low ? (value - min) / (low - min) : (max - value) / (max - high)));
}
const band = (value) =>
  value == null ? "unknown" : value >= 80 ? "good" : value >= 40 ? "marginal" : "poor";
function rotation(crop, previousName) {
  const previous = previousName && requirement(previousName);
  if (!previous) return { status: "unknown" };
  if (previous.key === crop.key) return { status: "repeat", previous: previous.key };
  if (previous.family === crop.family)
    return { status: "same_family", previous: previous.key, family: crop.family };
  if (crop.group === "legume") return { status: "legume_break", previous: previous.key };
  return { status: "different_family", previous: previous.key };
}
function assessSuitability({ climate, ph, phBasis, sowingMonth, irrigated, previousCrop }) {
  return reference.crops
    .map((crop) => {
      const growth = Math.round((crop.growth_days[0] + crop.growth_days[1]) / 2),
        months = Math.max(1, Math.min(12, Math.round(growth / 30.4)));
      const span = Array.from({ length: months }, (_, i) => (sowingMonth - 1 + i) % 12);
      const temperatures = span.map((m) => climate.mean_temperature_c[m]),
        rain = span.reduce((n, m) => n + climate.rain_mm_per_day[m] * days[m], 0);
      const factors = {
        temperature: {
          score: Math.min(...temperatures.map((v) => score(v, crop.temperature_c))),
          coolest_month_c: round(Math.min(...temperatures)),
          warmest_month_c: round(Math.max(...temperatures)),
          range: crop.temperature_c,
        },
        rainfall: {
          score: score(rain, crop.rainfall_mm),
          season_mm: Math.round(rain),
          range: crop.rainfall_mm,
        },
        ph: { score: score(ph, crop.ph), value: ph ?? null, basis: phBasis, range: crop.ph },
      };
      // Irrigation can fill a dry season but cannot remove excess rain.
      const excess = rain > crop.rainfall_mm[2],
        rainCounts = !irrigated || excess;
      const used = [
          factors.temperature.score,
          ...(rainCounts ? [factors.rainfall.score] : []),
          ...(factors.ph.score == null ? [] : [factors.ph.score]),
        ],
        overall = Math.min(...used);
      const limiting = ["temperature", ...(rainCounts ? ["rainfall"] : []), "ph"].filter(
        (k) => factors[k].score != null && factors[k].score === overall && overall < 100,
      );
      return {
        key: crop.key,
        tamil: crop.tamil,
        scientific_name: crop.scientific_name,
        growth_days: growth,
        growth_day_range: crop.growth_days,
        score: overall,
        band: band(overall),
        limiting,
        factors,
        water_gap_mm: Math.max(0, Math.round(crop.rainfall_mm[1] - rain)),
        rotation: rotation(crop, previousCrop),
      };
    })
    .sort((a, b) => b.score - a.score || a.water_gap_mm - b.water_gap_mm || a.key.localeCompare(b.key));
}
const { crops, ...referenceInfo } = reference;
module.exports = {
  assessSuitability,
  score,
  rotation,
  requirement,
  referenceInfo,
  cropNames: crops.map(({ key, tamil }) => ({ key, tamil })),
};
