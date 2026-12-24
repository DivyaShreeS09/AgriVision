const { validDate } = require("./cropWater");

const finite = (v) => typeof v === "number" && Number.isFinite(v);

const round = (v) => Math.round(v * 100) / 100;
const heavyRainReference = 64.5;
const rainfallCriteria = "https://mausam.imd.gov.in/imd_latest/contents/pdf/forecasting_sop.pdf#page=25";

function environmentalOutlook(weather, cropWater) {
  const findings = [];

  const daily = weather?.forecast || weather?.data?.daily || {};

  const dates = daily.time;
  const maximum = daily.temperature_2m_max;
  const minimum = daily.temperature_2m_min;
  if (
    weather?.status === "available" &&
    weather.retrieved_at &&
    weather.source &&
    Array.isArray(dates) &&
    Array.isArray(daily.precipitation_sum) &&
    daily.precipitation_sum.length === dates.length
  ) {
    const heavyDays = dates.flatMap((date, index) => {
      const amount = daily.precipitation_sum[index];
      return validDate(date) && finite(amount) && amount >= heavyRainReference
        ? [{ date, amount_mm: amount }]
        : [];
    });
    if (heavyDays.length)
      findings.push({
        category: "heavy_rain",
        title: "Modeled rain reaches a heavy-rain reference amount",
        explanation:
          "Check field drainage before the indicated days and review official weather advisories. The forecast uses Indian calendar days and does not establish an IMD warning or field flooding.",
        evidence: {
          source: weather.source,
          timestamp: weather.retrieved_at,
          days: heavyDays,
          threshold_mm: heavyRainReference,
          criteria: "IMD 24-hour rainfall intensity reference",
          criteria_url: rainfallCriteria,
          time_basis: "Asia/Kolkata calendar day",
        },
      });
  }

  let temperature = { status: "unavailable", reason: "Complete temperature forecast required." };

  if (
    Array.isArray(dates) &&
    dates.length === 7 &&
    dates.every(
      (date, i) => validDate(date) && (i === 0 || Date.parse(date) - Date.parse(dates[i - 1]) === 86400000),
    ) &&
    Array.isArray(maximum) &&
    Array.isArray(minimum) &&
    maximum.length === dates.length &&
    minimum.length === dates.length &&
    maximum.every(
      (v, i) => finite(v) && finite(minimum[i]) && v >= minimum[i] && minimum[i] >= -90 && v <= 65,
    )
  ) {
    const peak = Math.max(...maximum);
    const lowest = Math.min(...minimum);

    temperature = {
      status: "available",
      maximum_c: peak,
      minimum_c: lowest,
      peak_date: dates[maximum.indexOf(peak)],
      average_daily_maximum_c: round(maximum.reduce((a, b) => a + b, 0) / maximum.length),
      daily: dates.map((date, i) => ({
        date,
        maximum_c: maximum[i],
        minimum_c: minimum[i],
      })),
      source: weather.source,
      kind: "modeled_weather_forecast",
    };

    findings.push({
      category: "temperature",
      title: "Upcoming temperature conditions",
      explanation: `Forecast temperatures range from ${lowest} to ${peak} degrees Celsius. Compare with locally recommended conditions for your crop and growth stage.`,
      evidence: {
        maximum_c: peak,
        minimum_c: lowest,
        peak_date: temperature.peak_date,
        source: weather.source,
      },
    });
  }

  let water = { status: "unavailable", reason: cropWater?.reason || "Crop water assessment unavailable." };

  let growth = { status: "unavailable", reason: "Confirmed crop calendar required." };

  if (
    cropWater?.status === "available" &&
    Array.isArray(cropWater.daily) &&
    cropWater.daily.length &&
    finite(cropWater.rainfall_minus_crop_et_mm)
  ) {
    const rows = cropWater.daily;

    const balance = cropWater.rainfall_minus_crop_et_mm;

    water = {
      status: "available",
      rainfall_mm: cropWater.rainfall_mm,
      estimated_crop_et_mm: cropWater.crop_et_mm,
      balance_mm: balance,
      period_start: cropWater.period_start,
      period_end: cropWater.period_end,
      covered_days: cropWater.covered_days,
      source: cropWater.source,
      weather_source: cropWater.weather_source,
    };

    growth = {
      status: "available",
      estimated_stage: rows[0].estimated_stage,
      final_forecast_stage: rows.at(-1).estimated_stage,
      days_after_planting: rows[0].days_after_planting,
      stage_changes: rows
        .filter((row, i) => i > 0 && row.estimated_stage !== rows[i - 1].estimated_stage)
        .map((row) => ({
          date: row.date,
          stage: row.estimated_stage,
        })),
      kind: "calendar_estimate",
    };

    findings.push({
      category: "crop_water",
      title:
        balance < 0
          ? "Forecast rainfall below estimated crop water loss"
          : "Forecast rainfall meets estimated crop water loss",
      explanation:
        balance < 0
          ? "Check field moisture and irrigation records. The estimated difference does not establish actual water stress."
          : "Continue checking field moisture and drainage. Rainfall totals do not establish actual root-zone water availability.",
      evidence: water,
    });

    findings.push({
      category: "growth",
      title: "Estimated crop stage: " + growth.estimated_stage,
      explanation:
        "Confirm the actual growth stage in the field. Calendar estimates may differ from crop development.",
      evidence: growth,
    });
  }

  const sections = [temperature, water, growth];

  const available = sections.filter((item) => item.status === "available").length;

  return {
    status: available === 3 ? "available" : available ? "partial" : "unavailable",
    temperature,
    water,
    growth,
    findings,
    limitations: [
      "Weather forecasts are modeled, not on-farm measurements.",
      "Crop growth stages are calendar estimates.",
      "Crop water balance excludes irrigation, runoff and soil storage.",
      "No calibrated heat-stress or drought diagnosis is provided.",
    ],
  };
}

module.exports = { environmentalOutlook, heavyRainReference };
