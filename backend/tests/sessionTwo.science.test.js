const { test } = require("node:test"),
  assert = require("node:assert/strict");
test("outcome comparisons bracket the entire action date and never impute an execution hour", () => {
  const { compareObservations } = require("../services/actionOutcomes");
  const row = (date, mean) => ({
    sensor: "sentinel-2",
    resolutionM: 20,
    acquiredAt: date,
    result: {
      collection: "sentinel-2-c1-l2a",
      processing_method: "sentinel-c1-nearest-v3",
      indices: { NDVI: { mean, valid_coverage: 0.9 } },
    },
  });
  const before = row("2025-02-01T09:00:00Z", 0.1),
    after = row("2025-02-03T09:00:00Z", 0.2),
    interval = {
      start: new Date("2025-02-02T00:00:00+05:30"),
      end: new Date("2025-02-02T23:59:59.999+05:30"),
    };
  assert.equal(compareObservations(before, after, interval).difference, 0.1);
  assert.throws(() => compareObservations(before, row("2025-02-02T12:00:00Z", 0.3), interval), /bracket/);
  assert.throws(
    () => compareObservations({ ...before, result: { indices: before.result.indices } }, after, interval),
    /processing/,
  );
  assert.throws(() => compareObservations(before, { ...after, resolutionM: 30 }, interval), /processing/);
});
test("planting-aligned comparisons preserve mixed-canopy scope, exact age and sensor separation", () => {
  const { alignStages } = require("../services/stageComparison");
  const season = {
    _id: "season",
    plotId: "plot",
    name: "Fixture",
    startDate: "2025-02-01",
    mode: "intercrop",
    crops: [
      { crop: "Rice", plantingDate: "2025-02-01", stageDurations: [20, 30, 40, 30] },
      { crop: "Black gram" },
    ],
  };
  const row = {
    _id: "first",
    plotId: "plot",
    sensor: "sentinel-2",
    resolutionM: 20,
    acquiredAt: "2025-02-10T09:00:00Z",
    validCoverage: 0.9,
    result: {
      collection: "sentinel-2-c1-l2a",
      processing_method: "sentinel-c1-nearest-v3",
      indices: { NDVI: { mean: 0.4, valid_coverage: 0.9 } },
    },
  };
  const result = alignStages([season], [row, { ...row, _id: "wrong", plotId: "other" }]);
  assert.equal(result.series.length, 1);
  assert.equal(result.series[0].points.length, 1);
  assert.equal(result.series[0].points[0].age_days, 9);
  assert.equal(result.series[0].signal_scope, "mixed_canopy_not_crop_isolated");
  assert.equal(result.omitted.length, 1);
});
test("sensor type/units, future bounds and rainfall accumulation periods are explicit", () => {
  const { validateReading } = require("../services/sensorEvidence"),
    now = new Date("2026-12-16T03:00:00Z"),
    value = { sampleId: "fixture", observedAt: "2026-12-15T02:00:00Z", value: 0.3 };
  assert.equal(validateReading(value, { quantity: "soil_moisture", unit: "m3/m3" }, now).value, 0.3);
  assert.throws(() => validateReading(value, { quantity: "soil_moisture", unit: "%" }, now), /unit/);
  assert.throws(() => validateReading(value, { quantity: "rainfall", unit: "mm" }, now), /interval/);
  assert.throws(
    () =>
      validateReading(
        { ...value, observedAt: "2026-12-16T03:03:00Z" },
        { quantity: "temperature", unit: "degC" },
        now,
      ),
    /timestamp/,
  );
  assert.throws(
    () =>
      validateReading(
        { ...value, observedAt: "2026-10-01T00:00:00Z" },
        { quantity: "temperature", unit: "degC" },
        now,
      ),
    /timestamp/,
  );
});
test("conflicting registered and active crop records withhold growth and water estimates", async () => {
  const { assessFarm } = require("../services/farmAssessment");
  const farm = {
    cropType: "Rice",
    district: "Madurai",
    districtSource: "user_entered",
    location: { coordinates: [78.001, 10.001] },
    boundaries: {
      coordinates: [
        [
          [78, 10],
          [78.002, 10],
          [78.002, 10.002],
          [78, 10.002],
          [78, 10],
        ],
      ],
    },
    area: 0.1,
    areaSource: "boundary_geodesic_estimate",
  };
  const result = await assessFarm(farm, {
    intelligence: async () => ({ status: "unavailable" }),
    vegetationAssessment: async () => ({ status: "unavailable" }),
    loadSavedMarket: async () => null,
    loadProfile: async () => null,
    lifecycle: [
      {
        _id: "fixture",
        name: "Maize fixture",
        status: "open",
        startDate: "2025-01-01",
        crops: [{ crop: "Maize" }],
        areaHa: 0.1,
        events: [],
      },
    ],
    now: new Date("2026-12-16T02:00:00Z"),
  });
  assert.equal(result.status, "partial");
  assert.equal(result.uncertainty.crop_context_withheld, true);
  assert.equal(result.crop_water.status, "unavailable");
  assert.equal(result.crop_development, null);
  assert.equal(result.uncertainty.conflicts[0].code, "registered_crop_differs_from_active_season");
});

test("season intelligence joins action links once and withholds voided or missing record amounts", () => {
  const { linkedOutcomes } = require("../services/seasonIntelligence");
  const season = {
    _id: "season",
    events: [
      { _id: "sale", kind: "sale", date: "2026-12-16", amountPaise: 2500, quantity: 5, unit: "kg" },
      { _id: "void", kind: "expense", amountPaise: 3000, voidedAt: new Date() },
    ],
  };
  const link = (eventId, seasonId = "season") => ({
    eventId,
    seasonId,
    actionId: "check",
    planRevision: "revision",
    at: new Date(),
  });
  const result = linkedOutcomes(season, [
    link("sale"),
    link("void"),
    link("missing"),
    link("sale", "different-season"),
  ]);
  assert.equal(result.length, 3);
  assert.equal(result[0].recorded_amount_paise, 2500);
  assert.equal(result[1].record_state, "voided");
  assert.equal(result[1].recorded_amount_paise, null);
  assert.equal(result[2].record_state, "missing");
  assert.equal(season.events[0].amountPaise, 2500);
});
