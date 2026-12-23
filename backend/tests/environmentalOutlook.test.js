const test = require("node:test");
const assert = require("node:assert/strict");

const { environmentalOutlook } = require("../services/environmentalOutlook");

const { weatherAssessment } = require("../services/farmAssessment");

const dates = Array.from({ length: 7 }, (_, i) => `2026-12-0${i + 1}`);
const now = new Date("2026-12-01T07:00:00Z");
const forecastMetadata = {
  period_kind: "forecast",
  calendar_timezone: "Asia/Kolkata",
  retrieved_at: now.toISOString(),
};

const weather = {
  status: "available",
  source: "Test weather fixture",
  forecast: {
    time: dates,
    temperature_2m_max: [30, 31, 32, 33, 34, 35, 36],
    temperature_2m_min: [20, 21, 22, 23, 24, 25, 26],
  },
};

const water = {
  status: "available",
  rainfall_mm: 5,
  crop_et_mm: 20,
  rainfall_minus_crop_et_mm: -15,
  period_start: dates[0],
  period_end: dates[1],
  covered_days: 2,
  daily: [
    {
      date: dates[0],
      estimated_stage: "Development",
      days_after_planting: 39,
    },
    {
      date: dates[1],
      estimated_stage: "Mid-season",
      days_after_planting: 40,
    },
  ],
};

test("Temperature outlook reports actual forecast extrema", () => {
  const result = environmentalOutlook(weather, null);

  assert.equal(result.status, "partial");
  assert.equal(result.temperature.maximum_c, 36);
  assert.equal(result.temperature.minimum_c, 20);
  assert.equal(result.temperature.peak_date, dates[6]);
});

test("Heavy rain screening requires attributable forecast data and applies the published threshold", () => {
  const forecast = {
    ...weather,
    retrieved_at: now.toISOString(),
    forecast: { ...weather.forecast, precipitation_sum: [64.4, 64.5, 0, 0, 0, 80, 0] },
  };
  const finding = environmentalOutlook(forecast, null).findings.find((row) => row.category === "heavy_rain");
  assert.deepEqual(finding.evidence.days, [
    { date: dates[1], amount_mm: 64.5 },
    { date: dates[5], amount_mm: 80 },
  ]);
  assert.equal(finding.evidence.threshold_mm, 64.5);
  assert.match(finding.evidence.criteria_url, /mausam\.imd\.gov\.in/);
  assert.ok(
    !environmentalOutlook({ ...forecast, status: "partial" }, null).findings.some(
      (row) => row.category === "heavy_rain",
    ),
  );
});

test("Integrated outlook includes crop water and growth", () => {
  const result = environmentalOutlook(weather, water);

  assert.equal(result.status, "available");
  assert.equal(result.water.balance_mm, -15);
  assert.equal(result.growth.estimated_stage, "Development");
  assert.equal(result.growth.stage_changes.length, 1);
});

test("Missing sources do not produce fabricated results", () => {
  const result = environmentalOutlook(null, null);

  assert.equal(result.status, "unavailable");
  assert.equal(result.findings.length, 0);
});

test("Invalid temperature ranges are rejected", () => {
  const result = environmentalOutlook(
    {
      ...weather,
      forecast: {
        ...weather.forecast,
        temperature_2m_max: Array(7).fill(10),
      },
    },
    null,
  );

  assert.equal(result.temperature.status, "unavailable");
});

test("Duplicate forecast dates are rejected", () => {
  const result = environmentalOutlook(
    {
      ...weather,
      forecast: {
        ...weather.forecast,
        time: Array(7).fill(dates[0]),
      },
    },
    null,
  );

  assert.equal(result.temperature.status, "unavailable");
});

test("Incomplete crop water data is not treated as zero", () => {
  const result = environmentalOutlook(weather, {
    ...water,
    rainfall_minus_crop_et_mm: null,
  });

  assert.equal(result.water.status, "unavailable");
});

test("Reference water assessment rejects duplicate dates", () => {
  const result = weatherAssessment(
    {
      status: "available",
      ...forecastMetadata,
      data: {
        daily: {
          time: Array(7).fill(dates[0]),
          precipitation_sum: Array(7).fill(1),
          et0_fao_evapotranspiration: Array(7).fill(4),
        },
      },
    },
    now,
  );

  assert.equal(result.status, "partial");
  assert.equal(result.reference_balance_mm, null);
});

test("Complete reference weather series remains available", () => {
  const result = weatherAssessment(
    {
      status: "available",
      ...forecastMetadata,
      data: {
        daily: {
          time: dates,
          precipitation_sum: Array(7).fill(1),
          et0_fao_evapotranspiration: Array(7).fill(4),
        },
      },
    },
    now,
  );

  assert.equal(result.status, "available");
  assert.equal(result.reference_balance_mm, -21);
});
