const SOURCE = "FAO Irrigation Water Management, Chapter 3, Table 8";
const SOURCE_URL = "https://www.fao.org/4/s2022e/s2022e07.htm";
const RICE_SOURCE_URL = "https://www.fao.org/4/X0490E/x0490e0b.htm";

const CROPS = Object.freeze({
  tomato: [0.45, 0.75, 1.15, 0.8],
  brinjal: [0.45, 0.75, 1.15, 0.8],
  maize: [0.4, 0.8, 1.15, 0.7],
  groundnut: [0.45, 0.75, 1.05, 0.7],
  cotton: [0.45, 0.75, 1.15, 0.75],
  bajra: [0.35, 0.7, 1.1, 0.65],
  sorghum: [0.35, 0.75, 1.1, 0.65],
  potato: [0.45, 0.75, 1.15, 0.85],
  onion: [0.5, 0.75, 1.05, 0.85],
  soybean: [0.35, 0.75, 1.1, 0.6],
  sunflower: [0.35, 0.75, 1.15, 0.55],
});

const STAGES = ["Initial", "Development", "Mid-season", "Late-season"];

const DAY = 86400000;
const finite = (v) => typeof v === "number" && Number.isFinite(v);

const round = (v) => Math.round(v * 100) / 100;

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const time = Date.parse(value);

  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function normalizeCrop(crop) {
  const key = String(crop || "")
    .trim()
    .toLowerCase();

  return (
    {
      peanut: "groundnut",
      corn: "maize",
      eggplant: "brinjal",
      "pearl millet": "bajra",
      cumbu: "bajra",
      paddy: "rice",
      cholam: "sorghum",
    }[key] || key
  );
}

function unavailable(reason) {
  return { status: "unavailable", reason };
}

function stageAt(age, durations) {
  if (age < 0) return -1;

  let boundary = 0;

  for (let i = 0; i < 4; i++) {
    boundary += durations[i];
    if (age < boundary) return i;
  }

  return -1;
}

function cropStageWindow(plantingDate, durations, currentDate) {
  if (
    !validDate(plantingDate) ||
    !validDate(currentDate) ||
    !Array.isArray(durations) ||
    durations.length !== STAGES.length ||
    !durations.every((value) => Number.isInteger(value) && value >= 1 && value <= 365) ||
    durations.reduce((sum, value) => sum + value, 0) > 550
  )
    return null;
  const planting = Date.parse(plantingDate);
  const age = (Date.parse(currentDate) - planting) / DAY;
  const stage = stageAt(age, durations);
  if (stage < 0) return null;
  const offset = durations.slice(0, stage).reduce((sum, value) => sum + value, 0);
  const dateAt = (days) => new Date(planting + days * DAY).toISOString().slice(0, 10);
  return {
    stage: STAGES[stage],
    days_after_planting: age,
    stage_start: dateAt(offset),
    stage_end: dateAt(offset + durations[stage] - 1),
  };
}

function cropWaterAssessment({ crop, plantingDate, stageDurations, floodedRiceReference = false, daily }) {
  const key = normalizeCrop(crop);
  const rice = key === "rice";
  if (rice && floodedRiceReference !== true)
    return unavailable("Confirm the flooded-rice reference scenario to estimate rice evapotranspiration.");
  const coefficients = CROPS[key];

  if (!rice && !Array.isArray(coefficients))
    return unavailable("No verified coefficient reference for this crop.");

  if (!validDate(plantingDate)) return unavailable("A confirmed planting or establishment date is required.");

  if (
    !Array.isArray(stageDurations) ||
    stageDurations.length !== 4 ||
    !stageDurations.every((n) => Number.isInteger(n) && n >= 1 && n <= 365)
  )
    return unavailable("Confirm the four reference growth-stage durations.");

  const totalDays = stageDurations.reduce((a, b) => a + b, 0);

  if (totalDays > 550) return unavailable("Unsupported crop duration.");

  const dates = daily?.time;
  const rainfall = daily?.precipitation_sum;
  const referenceET = daily?.et0_fao_evapotranspiration;

  if (
    !Array.isArray(dates) ||
    dates.length < 1 ||
    dates.length > 366 ||
    !Array.isArray(rainfall) ||
    !Array.isArray(referenceET) ||
    rainfall.length !== dates.length ||
    referenceET.length !== dates.length
  )
    return unavailable("Complete weather series required.");

  if (referenceET.every((v) => v === null))
    return unavailable(
      "This forecast does not report reference water loss, so crop water use is not calculated.",
    );

  let previous = null;
  const rows = [];

  for (let i = 0; i < dates.length; i++) {
    const date = dates[i];

    if (!validDate(date)) return unavailable("Invalid weather date.");

    const timestamp = Date.parse(date);

    if (previous !== null && timestamp - previous !== DAY)
      return unavailable("Weather dates are missing or duplicated.");

    previous = timestamp;

    if (!finite(rainfall[i]) || !finite(referenceET[i]) || rainfall[i] < 0 || referenceET[i] < 0)
      return unavailable("Missing or invalid weather measurements.");

    const age = (timestamp - Date.parse(plantingDate)) / DAY;
    const stage = stageAt(age, stageDurations);

    if (stage < 0) continue;

    const stageDay = age - stageDurations.slice(0, stage).reduce((total, days) => total + days, 0);
    const fraction = stageDay / stageDurations[stage];
    // FAO-56 Table 12: 1.05 initial, 1.20 mid-season, upper observed end reference 0.90.
    const coefficient = rice
      ? [1.05, 1.05 + 0.15 * fraction, 1.2, 1.2 - 0.3 * fraction][stage]
      : coefficients[stage];
    const demand = referenceET[i] * coefficient;

    rows.push({
      date,
      days_after_planting: age,
      estimated_stage: STAGES[stage],
      coefficient: rice ? Number(coefficient.toFixed(4)) : coefficient,
      rainfall_mm: rainfall[i],
      reference_et_mm: referenceET[i],
      crop_et_mm: demand,
      rainfall_minus_crop_et_mm: rainfall[i] - demand,
    });
  }

  if (!rows.length) return unavailable("Weather period does not overlap the crop calendar.");

  const sum = (key) => round(rows.reduce((total, row) => total + row[key], 0));

  return {
    status: "available",
    kind: "reference_crop_water_estimate",
    crop: key,
    planting_date: plantingDate,
    stage_durations: stageDurations,
    source: rice ? "FAO-56 Chapter 6, Table 12 (flooded-rice reference)" : SOURCE,
    source_url: rice ? RICE_SOURCE_URL : SOURCE_URL,
    covered_days: rows.length,
    requested_days: dates.length,
    period_start: rows[0].date,
    period_end: rows.at(-1).date,
    rainfall_mm: sum("rainfall_mm"),
    crop_et_mm: sum("crop_et_mm"),
    rainfall_minus_crop_et_mm: sum("rainfall_minus_crop_et_mm"),
    daily: rows.map((row) => ({
      ...row,
      crop_et_mm: round(row.crop_et_mm),
      rainfall_minus_crop_et_mm: round(row.rainfall_minus_crop_et_mm),
    })),
    limitations: [
      rice
        ? "Flooded-rice reference uses the upper FAO end-stage coefficient of 0.90. It excludes puddling, ponded water storage, seepage and percolation."
        : "Generic FAO stage-average coefficients.",
      "Growth stages are calendar estimates.",
      "Not calibrated for this field or variety.",
      "Rainfall is not necessarily effective rainfall.",
      "Soil storage, irrigation and runoff are excluded.",
      "Not a prescribed irrigation volume or drought diagnosis.",
    ],
  };
}

module.exports = {
  cropWaterAssessment,
  cropStageWindow,
  normalizeCrop,
  validDate,
  stageAt,
  CROPS,
};
