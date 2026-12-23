const test = require("node:test");
const assert = require("node:assert/strict");

const { assessVegetationRows, buildFindings } = require("../services/farmAssessment");

const { comparableDates } = require("../services/vegetationSeries");

const { satelliteEvidence } = require("../services/satelliteEvidence");

const now = new Date("2026-12-03T12:00:00Z");

function row(date, value, coverage = 0.8, method = "sentinel-c1-nearest-v3") {
  return {
    itemId: date,
    acquiredAt: date,
    sensor: "sentinel-2",
    provider: "Test fixture",
    validCoverage: coverage,
    result: {
      collection: "sentinel-2-c1-l2a",
      processing_method: method,
      indices: {
        NDVI: { mean: value },
        NDMI: { mean: value },
      },
    },
  };
}

function findings(vegetation) {
  const unavailable = { status: "unavailable" };

  return buildFindings(unavailable, unavailable, vegetation, unavailable);
}

test("Later acquisition on the same day is rejected", () => {
  const result = satelliteEvidence([row("2026-12-03T18:00:00Z", 0.4)], "sentinel-2", now);

  assert.equal(result.ndvi.status, "unavailable");
});

test("Earlier acquisition on the same day is accepted", () => {
  const result = satelliteEvidence([row("2026-12-03T08:00:00Z", 0.4)], "sentinel-2", now);

  assert.equal(result.ndvi.status, "available");
});

test("Impossible vegetation index is excluded", () => {
  assert.equal(comparableDates([row("2026-12-01", 1.2)], "NDVI").length, 0);
});

test("Impossible coverage is excluded", () => {
  assert.equal(comparableDates([row("2026-12-01", 0.4, 1.2)], "NDVI").length, 0);
});

test("Valid negative NDMI is retained", () => {
  const result = comparableDates([row("2026-12-01", -0.3)], "NDMI");

  assert.equal(result.length, 1);
  assert.equal(result[0].value, -0.3);
});

test("Old farm observations are explicitly stale", () => {
  const result = assessVegetationRows([row("2026-09-20", 0.7), row("2026-10-01", 0.3)], "sentinel-2", now);

  assert.equal(result.status, "stale");
  assert.equal(result.evidence.ndmi.change, null);
  assert.equal(findings(result).length, 0);
  assert.equal(result.series.NDMI.observations, 2);
});

test("Long observation gap cannot trigger current decline", () => {
  const result = assessVegetationRows([row("2026-09-01", 0.7), row("2026-12-01", 0.3)], "sentinel-2", now);

  assert.equal(result.status, "available");
  assert.equal(result.evidence.ndmi.change, null);
  assert.equal(findings(result).length, 0);
});

test("Recent comparable decline triggers field check", () => {
  const result = assessVegetationRows([row("2026-11-25", 0.7), row("2026-12-01", 0.3)], "sentinel-2", now);

  assert.equal(result.status, "available");
  assert.equal(result.evidence.ndmi.change.gap_days, 6);
  assert.ok(findings(result).some((item) => item.category === "vegetation"));
});

test("Different processing methods cannot trigger decline", () => {
  const result = assessVegetationRows(
    [row("2026-11-25", 0.7, 0.8, "v1"), row("2026-12-01", 0.3, 0.8, "sentinel-c1-nearest-v3")],
    "sentinel-2",
    now,
  );

  assert.equal(result.evidence.ndmi.change, null);
  assert.equal(findings(result).length, 0);
});

test("Future observation is excluded from historical summary", () => {
  const result = assessVegetationRows(
    [row("2026-12-01", 0.4), row("2026-12-03T18:00:00Z", 0.9)],
    "sentinel-2",
    now,
  );

  assert.equal(result.series.NDVI.observations, 1);
  assert.equal(result.series.NDVI.latest.value, 0.4);
});

test("Historical observations remain available for charts", () => {
  const result = assessVegetationRows([row("2026-09-01", 0.5), row("2026-09-15", 0.7)], "sentinel-2", now);

  assert.equal(result.status, "stale");
  assert.equal(result.periods.length, 1);
  assert.equal(result.periods[0].ndvi, 0.6);
  assert.equal(result.periods[0].ndvi_dates, 2);
});
