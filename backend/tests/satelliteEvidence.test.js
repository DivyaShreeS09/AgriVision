const test = require("node:test");
const assert = require("node:assert/strict");

const { satelliteEvidence, combineEvidence } = require("../services/satelliteEvidence");

const now = new Date("2026-12-03T12:00:00Z");

function observation(date, value, coverage = 0.8, sensor = "sentinel-2") {
  return {
    itemId: date + sensor,
    acquiredAt: date,
    sensor,
    provider: "Test fixture",
    validCoverage: coverage,
    result: {
      collection: sensor === "sentinel-2" ? "sentinel-2-c1-l2a" : "landsat-c2-l2",
      processing_method: sensor === "sentinel-2" ? "sentinel-c1-nearest-v3" : "nearest-per-index-v2",
      indices: {
        NDVI: { mean: value },
        NDMI: { mean: value },
      },
    },
  };
}

test("Recent valid satellite observation is available", () => {
  const result = satelliteEvidence([observation("2026-12-01", 0.4)], "sentinel-2", now);

  assert.equal(result.status, "available");
  assert.equal(result.ndmi.age_days, 2);
});

test("Stale observation cannot drive current findings", () => {
  const result = satelliteEvidence([observation("2026-10-01", 0.4)], "sentinel-2", now);

  assert.equal(result.ndmi.status, "stale");
  assert.equal(result.ndmi.change, null);
});

test("Low coverage is excluded", () => {
  const result = satelliteEvidence([observation("2026-12-01", 0.4, 0.2)], "sentinel-2", now);

  assert.equal(result.status, "unavailable");
});

test("Impossible index values are rejected", () => {
  const result = satelliteEvidence([observation("2026-12-01", 1.5)], "sentinel-2", now);

  assert.equal(result.status, "unavailable");
});

test("Future observations are excluded", () => {
  const result = satelliteEvidence([observation("2026-12-04", 0.4)], "sentinel-2", now);

  assert.equal(result.status, "unavailable");
});

test("Different sensors are not mixed", () => {
  const result = satelliteEvidence(
    [observation("2026-11-25", 0.6, 0.8, "landsat"), observation("2026-12-01", 0.4)],
    "sentinel-2",
    now,
  );

  assert.equal(result.ndmi.observations, 1);
  assert.equal(result.ndmi.change, null);
});

test("Long comparison gaps are excluded", () => {
  const result = satelliteEvidence(
    [observation("2026-09-01", 0.6), observation("2026-12-01", 0.4)],
    "sentinel-2",
    now,
  );

  assert.equal(result.ndmi.change, null);
});

test("Combined evidence recommends field inspection", () => {
  const satellite = satelliteEvidence(
    [observation("2026-11-25", 0.6), observation("2026-12-01", 0.4)],
    "sentinel-2",
    now,
  );

  const result = combineEvidence(
    {
      water: { status: "available", balance_mm: -15 },
      findings: [],
    },
    satellite,
  );

  assert.equal(result.findings[0].category, "combined_water_evidence");
});

test("Missing satellite evidence preserves weather findings", () => {
  const result = combineEvidence(
    {
      temperature: { status: "available" },
      findings: [{ category: "temperature" }],
    },
    satelliteEvidence([], "sentinel-2", now),
  );

  assert.equal(result.status, "partial");
  assert.equal(result.findings[0].category, "temperature");
});

test("Stale satellite data cannot trigger combined warning", () => {
  const satellite = satelliteEvidence(
    [observation("2026-09-20", 0.6), observation("2026-10-01", 0.4)],
    "sentinel-2",
    now,
  );

  const result = combineEvidence(
    {
      water: { status: "available", balance_mm: -15 },
      findings: [],
    },
    satellite,
  );

  assert.ok(!result.findings.some((x) => x.category === "combined_water_evidence"));
});
