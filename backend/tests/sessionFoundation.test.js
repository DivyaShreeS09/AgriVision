const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { covers, nameKey } = require("../services/districtBoundaries");
const square = (x, y, size) => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
  [x, y],
];
test("district containment rejects holes and concave/edge crossings; aliases preserve known names", () => {
  const outer = square(78, 10, 1),
    hole = square(78.4, 10.4, 0.2);
  assert.equal(covers([outer, hole], square(78.1, 10.1, 0.1), [78.15, 10.15]), true);
  assert.equal(covers([outer, hole], square(78.3, 10.3, 0.4), [78.31, 10.31]), false);
  assert.equal(covers([outer], square(78.9, 10.9, 0.2), [78.95, 10.95]), false);
  assert.equal(nameKey("Thiruvallur"), nameKey("Tiruvallur"));
});
test("persistent cache preserves original observation/retrieval times and reports age", () => {
  const { decorate } = require("../services/providerPersistence");
  const retrieved = "2026-12-15T01:00:00.000Z",
    observed = "2026-12-14";
  const row = {
    sourceId: "open-meteo",
    payload: { retrieved_at: retrieved, observation_date: observed },
    retrievedAt: new Date(retrieved),
    expiresAt: new Date("2026-12-15T02:00:00Z"),
  };
  const result = decorate(row, true, new Date("2026-12-15T01:10:00Z"));
  assert.equal(result.retrieved_at, retrieved);
  assert.equal(result.observation_date, observed);
  assert.equal(result.cache_age_seconds, 600);
  assert.equal(result.cache_hit, true);
  assert.equal(row.payload.cache_hit, undefined);
});
test("collector resumes a long outage through persisted14day windows without skipping intervening dates", () => {
  const { discoveryWindow, advanceHistory } = require("../services/satelliteCollection");
  const now = new Date("2026-12-16T02:00:00Z");
  let job = { historyCompleted: true, lastCatalogueAt: new Date("2026-10-01T06:00:00Z") };
  let window = discoveryWindow(job, now);
  assert.equal(window.start_date, "2026-10-01");
  assert.equal(window.end_date, "2026-10-14");
  const progress = advanceHistory(job, window, now);
  assert.equal(progress.delay, 60000);
  job = { ...job, ...progress.fields, lastCatalogueAt: now };
  window = discoveryWindow(job, now);
  assert.equal(window.start_date, "2026-10-15");
  assert.equal(window.end_date, "2026-10-28");
  let iterations = 0;
  while (window.end_date < "2026-12-16" && iterations++ < 10) {
    job = { ...job, ...advanceHistory(job, window, now).fields };
    window = discoveryWindow(job, now);
  }
  assert.equal(window.end_date, "2026-12-16");
  assert.equal(advanceHistory(job, window, now).fields.catchupCursor, null);
});
test("closed seasons withhold current forecasts, scope satellite dates and retain actual outcomes", async () => {
  const { assessSeason } = require("../services/seasonIntelligence");
  let observedQuery;
  let calls = 0;
  const farm = {
    _id: "507f1f77bcf86cd799439011",
    boundaries: { type: "Polygon", coordinates: [square(78, 10, 0.1)] },
    location: { coordinates: [78.01, 10.01] },
    district: "Madurai",
    districtSource: "user_entered",
  };
  const season = {
    _id: "507f1f77bcf86cd799439012",
    startDate: "2025-01-01",
    endDate: "2025-03-31",
    status: "closed",
    areaHa: 1,
    crops: [{ crop: "Rice" }],
    mode: "single_crop",
    events: [
      { _id: "h", kind: "harvest", quantity: 0, date: "2025-03-31", recordedAt: new Date("2025-04-01") },
    ],
  };
  const result = await assessSeason(farm, season, {
    loadObservations: async (q) => {
      observedQuery = q;
      return [];
    },
    loadOutcomes: async () => [],
    loadSeasons: async () => [],
    assess: async () => {
      calls++;
      return {};
    },
  });
  assert.equal(calls, 0);
  assert.equal(+observedQuery.acquiredAt.$gte, +new Date("2025-01-01T00:00:00+05:30"));
  assert.equal(+observedQuery.acquiredAt.$lte, +new Date("2025-03-31T23:59:59.999+05:30"));
  assert.equal(result.accounting.harvestKg, 0);
  assert.equal(result.accounting.netMarginPaise, null);
  assert.equal(result.farmer_records[0].kind, "harvest");
  assert.equal(result.satellite_reference.scope, "whole_farm_observations");
  assert.equal(result.actions.length, 0);
});
test("intercropped seasons retain each crop context without borrowing another season profile or whole-farm satellite rows", async () => {
  const { assessSeason } = require("../services/seasonIntelligence"),
    seen = [];
  const farm = {
    _id: "507f1f77bcf86cd799439011",
    location: { coordinates: [78, 10] },
    boundaries: { type: "Polygon", coordinates: [square(78, 10, 0.1)] },
  };
  const season = {
    _id: "507f1f77bcf86cd799439012",
    startDate: "2025-01-01",
    status: "open",
    areaHa: 1,
    crops: [{ crop: "Rice" }, { crop: "Black gram" }],
    mode: "intercrop",
    events: [],
  };
  const result = await assessSeason(farm, season, {
    loadObservations: async () => [],
    loadOutcomes: async () => [],
    loadSeasons: async () => [],
    assess: async (view, options) => {
      seen.push(view.cropType);
      assert.equal(await options.loadProfile(), null);
      assert.equal(options.lifecycle[0], season);
      const satellite = await options.vegetationAssessment();
      assert.equal(satellite.stored_observations, 0);
      return { status: "unavailable", findings: [] };
    },
  });
  assert.deepEqual(seen, ["Rice", "Black gram"]);
  assert.equal(result.crop_assessments.length, 2);
});
