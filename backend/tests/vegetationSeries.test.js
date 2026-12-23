const { test } = require("node:test");
const assert = require("node:assert/strict");
const { comparableDates, summarizeVegetation } = require("../services/vegetationSeries");
const row = (date, value, coverage, method = "nearest-v2") => ({
  acquiredAt: new Date(date),
  provider: "fixture",
  result: {
    processing_method: method,
    indices: {
      NDVI: { mean: value, valid_coverage: coverage },
      NDMI: { mean: value, valid_coverage: coverage },
    },
  },
});
test("daily series picks best coverage and excludes older processing methods", () => {
  const rows = [
    row("2025-03-02T08:00Z", 0.4, 0.9),
    row("2025-03-02T09:00Z", 0.3, 0.6),
    row("2025-03-01T09:00Z", 0.8, 1, "legacy"),
    row("2025-03-03T09:00Z", 0.9, 0.2),
  ];
  const points = comparableDates(rows, "NDVI");
  assert.deepEqual(
    points.map((point) => [point.date, point.value]),
    [["2025-03-02", 0.4]],
  );
  assert.equal(summarizeVegetation(rows).periods[0].ndvi, null);
});
test("reference uses same calendar month and at least two earlier years", () => {
  const rows = ["2022", "2023", "2024"].flatMap((year, index) =>
    [1, 8, 15].map((day) => row(year + "-03-" + String(day).padStart(2, "0"), 0.2 + index * 0.1, 0.9)),
  );
  rows.push(row("2024-04-02", 0.9, 0.9));
  assert.equal(summarizeVegetation(rows).series.NDVI.calendar_reference, null);
  const series = summarizeVegetation(rows.slice(0, -1)).series.NDVI;
  assert.equal(series.calendar_reference.samples, 6);
  assert.equal(series.calendar_reference.years, 2);
  assert.ok(series.median_slope_per_30_days > 0);
});

test("Legacy Sentinel observations are excluded from scientific decisions", () => {
  const legacy = {
    ...row("2026-11-23", 0.72, 1, "nearest-per-index-v2"),
    sensor: "sentinel-2",
  };

  assert.equal(comparableDates([legacy], "NDMI").length, 0);
  assert.equal(summarizeVegetation([legacy]).series.NDVI.latest, null);
});

test("Collection 1 observations remain scientifically eligible", () => {
  const current = {
    ...row("2026-11-23", 0.81, 1, "sentinel-c1-nearest-v3"),
    sensor: "sentinel-2",
  };

  current.result.collection = "sentinel-2-c1-l2a";

  const points = comparableDates([current], "NDVI");

  assert.equal(points.length, 1);
  assert.equal(points[0].value, 0.81);
});

test("Legacy Sentinel data cannot override Collection 1 observations", () => {
  const legacy = {
    ...row("2026-11-28", 0.95, 1, "nearest-per-index-v2"),
    sensor: "sentinel-2",
  };

  const current = {
    ...row("2026-11-23", 0.81, 1, "sentinel-c1-nearest-v3"),
    sensor: "sentinel-2",
  };

  current.result.collection = "sentinel-2-c1-l2a";

  const points = comparableDates([legacy, current], "NDVI");

  assert.equal(points.length, 1);
  assert.equal(points[0].value, 0.81);
});

test("Landsat processing remains eligible", () => {
  const landsat = {
    ...row("2026-11-23", 0.65, 0.9, "nearest-per-index-v2"),
    sensor: "landsat",
  };

  assert.equal(comparableDates([landsat], "NDVI").length, 1);
});
