const test = require("node:test");
const assert = require("node:assert/strict");
const { indianDate } = require("../services/localDates");

const {
  validateFarm,
  weatherAssessment,
  marketAssessment,
  buildFindings,
  assessFarm,
} = require("../services/farmAssessment");

const farm = {
  id: "test",
  farmName: "Test field",
  cropType: "Tomato",
  district: "Madurai",
  districtSource: "user_entered",
  location: { coordinates: [78.05, 9.95] },
  boundaries: {
    coordinates: [
      [
        [78.05, 9.95],
        [78.051, 9.95],
        [78.051, 9.951],
        [78.05, 9.95],
      ],
    ],
  },
};
const fixtureNow = new Date("2026-12-01T07:00:00Z");
test("Calendar-matched greenness screening requires comparable recent and historical evidence", () => {
  const unavailable = { status: "unavailable" };
  const vegetation = {
    source: "Sentinel-2 fixture",
    evidence: { ndvi: { status: "available", value: 0.3, coverage: 0.9, date: "2026-12-01" } },
    series: { NDVI: { calendar_reference: { minimum: 0.4, maximum: 0.7, samples: 6, years: 2 } } },
  };
  const check = buildFindings(unavailable, unavailable, vegetation, unavailable)[0];
  assert.match(check.title, /same-month range/);
  assert.equal(check.evidence.historical_dates, 6);
  assert.equal(check.evidence.timestamp, "2026-12-01");
  assert.equal(buildFindings(unavailable, unavailable, { ...vegetation, series: {} }, unavailable).length, 0);
  vegetation.evidence.ndvi.status = "stale";
  assert.equal(buildFindings(unavailable, unavailable, vegetation, unavailable).length, 0);
});
const forecastMetadata = {
  period_kind: "forecast",
  calendar_timezone: "Asia/Kolkata",
  retrieved_at: fixtureNow.toISOString(),
};

test("Reject reversed coordinates", () => {
  assert.ok(
    validateFarm({
      ...farm,
      location: { coordinates: [9.95, 78.05] },
    }),
  );
});

test("Accept valid regional coordinates", () => {
  assert.equal(validateFarm(farm), null);
});

test("Reject a valid regional point outside the registered polygon", () => {
  assert.ok(validateFarm({ ...farm, location: { coordinates: [78.08, 9.95] } }));
});

test("Reject unconfirmed district", () => {
  assert.ok(
    validateFarm({
      ...farm,
      districtSource: undefined,
    }),
  );
});

test("Calculate reference water balance", () => {
  const result = weatherAssessment(
    {
      status: "available",
      ...forecastMetadata,
      data: {
        daily: {
          time: [
            "2026-12-01",
            "2026-12-02",
            "2026-12-03",
            "2026-12-04",
            "2026-12-05",
            "2026-12-06",
            "2026-12-07",
          ],
          precipitation_sum: Array(7).fill(2),
          et0_fao_evapotranspiration: Array(7).fill(4),
        },
      },
    },
    fixtureNow,
  );

  assert.equal(result.rainfall_mm, 14);
  assert.equal(result.reference_et_mm, 28);
  assert.equal(result.reference_balance_mm, -14);
});

test("Unified assessment accepts weather fetched after the request starts", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-01T07:00:00Z") });
  const assessment = await assessFarm(farm, {
    vegetationAssessment: async () => ({ status: "unavailable" }),
    loadSavedMarket: async () => null,
    intelligence: async (path) => {
      if (path !== "/weather") return { status: "unavailable" };
      t.mock.timers.setTime(Date.now() + 1250);
      const received = new Date();
      const dates = Array.from({ length: 7 }, (_, day) => indianDate(new Date(+received + day * 86400000)));
      return {
        status: "available",
        period_kind: "forecast",
        calendar_timezone: "Asia/Kolkata",
        retrieved_at: received.toISOString(),
        data: {
          daily: {
            time: dates,
            precipitation_sum: Array(7).fill(2),
            et0_fao_evapotranspiration: Array(7).fill(4),
          },
        },
      };
    },
  });
  assert.equal(assessment.sources.weather.status, "available");
  assert.equal(assessment.generated_at, "2026-12-01T07:00:01.250Z");
  assert.equal(assessment.sources.weather.retrieved_at, assessment.generated_at);
});

test("Missing rainfall is not zero rainfall", () => {
  const result = weatherAssessment(
    {
      status: "available",
      ...forecastMetadata,
      data: {
        daily: {
          time: [
            "2026-12-01",
            "2026-12-02",
            "2026-12-03",
            "2026-12-04",
            "2026-12-05",
            "2026-12-06",
            "2026-12-07",
          ],
          precipitation_sum: [2, 2, null, 2, 2, 2, 2],
          et0_fao_evapotranspiration: Array(7).fill(4),
        },
      },
    },
    fixtureNow,
  );

  assert.equal(result.reference_balance_mm, null);
});

test("Market unit must be verified", () => {
  assert.equal(
    marketAssessment({
      status: "available",
      unit: "unknown",
    }).status,
    "unavailable",
  );
});

test("Market comparison preserves variety and grade", () => {
  const date = new Date().toISOString().slice(0, 10);
  const record = {
    observed_date: date,
    district: "Madurai",
    grade: "Local",
    min_price: 3000,
    modal_price: 3500,
    max_price: 4000,
  };

  const result = marketAssessment({
    status: "available",
    unit: "INR/quintal",
    records: [
      { ...record, market: "A", variety: "Deshi" },
      { ...record, market: "B", variety: "Hybrid" },
    ],
  });

  assert.equal(result.comparable_groups.length, 2);
  assert.equal(result.comparable_groups[0][0].modal_price_per_kg, 35);
});

test("Farm assessment excludes newer price rows from another district or crop", async () => {
  const local = {
    state: "Tamil Nadu",
    district: "Madurai",
    commodity: "Tomato",
    observed_date: "2026-12-04",
    market: "Fixture market",
    variety: "Common",
    grade: "FAQ",
    min_price: 2000,
    modal_price: 2500,
    max_price: 3000,
  };
  const result = await assessFarm(farm, {
    now: new Date("2026-12-05T10:00:00Z"),
    vegetationAssessment: async () => ({ status: "unavailable" }),
    intelligence: async (path) =>
      path.startsWith("/commodity?")
        ? {
            status: "available",
            unit: "INR/quintal",
            records: [
              { ...local, district: "Thanjavur", observed_date: "2026-12-05" },
              { ...local, commodity: "Rice", observed_date: "2026-12-05" },
              { ...local, state: "Kerala", observed_date: "2026-12-05" },
              local,
            ],
          }
        : { status: "unavailable" },
  });
  assert.equal(result.sources.market.report_date, "2026-12-04");
  assert.equal(result.sources.market.comparable_groups[0].length, 1);
  assert.equal(result.sources.market.comparable_groups[0][0].modal_price_per_kg, 25);
});

test("Exact saved prices survive provider outage with preserved reporting age and scope", async () => {
  const now = new Date("2026-12-06T09:00:00Z");
  const record = {
    state: "Tamil Nadu",
    district: "Madurai",
    commodity: "Tomato",
    market: "Test market",
    observed_date: "2026-11-20",
    grade: "A",
    variety: "Local",
    min_price: 100,
    modal_price: 200,
    max_price: 300,
  };
  const result = await assessFarm(farm, {
    now,
    vegetationAssessment: async () => ({ status: "unavailable" }),
    intelligence: async (path) =>
      path.startsWith("/commodity?")
        ? { status: "unavailable", reason_code: "provider_access_denied" }
        : { status: "unavailable" },
    loadSavedMarket: async () => ({
      status: "available",
      unit: "INR/quintal",
      source: "Saved reported wholesale prices",
      records: [record, { ...record, district: "Chennai", observed_date: "2026-12-06" }],
    }),
  });
  assert.equal(result.sources.market.mode, "saved");
  assert.equal(result.sources.market.provider_issue, "provider_access_denied");
  assert.equal(result.sources.market.report_date, "2026-11-20");
  assert.equal(result.sources.market.status, "stale");
  assert.equal(
    result.findings.some((finding) => finding.category === "market"),
    false,
  );
});

test("Provider failure does not discard other sources", async () => {
  const result = await assessFarm(farm, {
    now: fixtureNow,
    intelligence: async (path) => {
      if (path === "/soil") throw new Error("Offline");
      if (path === "/weather")
        return {
          status: "available",
          ...forecastMetadata,
          data: {
            daily: {
              time: [
                "2026-12-01",
                "2026-12-02",
                "2026-12-03",
                "2026-12-04",
                "2026-12-05",
                "2026-12-06",
                "2026-12-07",
              ],
              precipitation_sum: Array(7).fill(2),
              et0_fao_evapotranspiration: Array(7).fill(4),
            },
          },
        };
      return { status: "unavailable" };
    },
    vegetationAssessment: async () => ({
      status: "unavailable",
    }),
  });

  assert.equal(result.status, "partial");
  assert.equal(result.sources.weather.status, "available");
  assert.equal(result.sources.soil.status, "unavailable");
});

test("Historical yield is not current yield", async () => {
  const result = await assessFarm(farm, {
    intelligence: async () => ({
      status: "available",
      prediction_year: 2014,
    }),
    vegetationAssessment: async () => ({
      status: "unavailable",
    }),
  });

  assert.equal(result.yield_model.status, "unavailable");
  assert.equal(result.yield_model.historical_prediction_year, 2014);
});

test("Unified assessment uses a matched crop profile and Indian calendar at midnight", async () => {
  const now = new Date("2026-12-03T18:40:00Z");
  const complete = {
    status: "available",
    period_kind: "forecast",
    calendar_timezone: "Asia/Kolkata",
    retrieved_at: "2026-12-03T18:35:00Z",
    source: "Fixture weather",
    cache_hit: true,
    cache_age_seconds: 300,
    data: {
      current: { time: "2026-12-04T00:00", relative_humidity_2m: 91 },
      daily: {
        time: Array.from({ length: 7 }, (_, i) => "2026-12-" + String(4 + i).padStart(2, "0")),
        precipitation_sum: Array(7).fill(1),
        et0_fao_evapotranspiration: Array(7).fill(5),
      },
    },
  };
  const input = { ...farm, _id: "test", area: 2, areaSource: "boundary_geodesic_estimate" };
  const deps = {
    now,
    loadProfile: async () => ({
      crop: "Tomato",
      plantingDate: "2026-12-04",
      stageDurations: [20, 20, 20, 20],
      updatedAt: "2026-12-03T18:31:00Z",
    }),
    soilTests: async () => [],
    vegetationAssessment: async () => ({ status: "unavailable" }),
    intelligence: async (path) =>
      path === "/weather"
        ? complete
        : path === "/yield-domain"
          ? {
              status: "available",
              prediction_year: 2014,
              source: "Fixture historical source",
              combinations: [
                { state: "Tamil Nadu", district: "Madurai", crop: "Tomato", season: "Whole Year" },
                { state: "Tamil Nadu", district: "Madurai", crop: "Rice", season: "Kharif" },
              ],
            }
          : { status: "unavailable" },
  };
  const result = await assessFarm(input, deps);
  assert.equal(result.farm.area_hectares, 2);
  assert.equal(result.crop_development.stage, "Initial");
  assert.equal(result.crop_water.covered_days, 7);
  assert.equal(result.sources.weather.cache_age_seconds, 300);
  assert.equal(result.sources.weather.period_start, "2026-12-04");
  assert.deepEqual(result.yield_model.historical_seasons, ["Whole Year"]);
  assert.equal(result.yield_model.status, "unavailable");
  assert.ok(result.findings.length >= 4);
  assert.ok(result.findings.every((finding) => finding.evidence.source && finding.evidence.timestamp));
  const wrongCrop = await assessFarm({ ...input, cropType: "Rice" }, deps);
  assert.equal(wrongCrop.crop_development, null);
  assert.equal(wrongCrop.crop_water.status, "unavailable");
  assert.deepEqual(wrongCrop.yield_model.historical_seasons, ["Kharif"]);

  const stale = weatherAssessment({ ...complete, retrieved_at: "2026-12-03T17:00:00Z" }, now);
  assert.equal(stale.status, "partial");
  assert.equal(stale.current, null);
  assert.equal(stale.forecast, null);
  assert.equal(stale.reference_balance_mm, null);
  assert.equal(
    weatherAssessment({ ...complete, retrieved_at: "2026-12-03T18:41:00Z" }, now).status,
    "partial",
  );
  assert.equal(weatherAssessment(complete, new Date("2026-12-03T18:29:00Z")).status, "partial");
  const futureModel = weatherAssessment(
    {
      ...complete,
      data: { ...complete.data, current: { time: "2026-12-04T00:30", relative_humidity_2m: 95 } },
    },
    now,
  );
  assert.equal(futureModel.status, "available");
  assert.equal(futureModel.current, null);

  const archive = weatherAssessment({ ...complete, period_kind: "archive" }, now);
  assert.equal(archive.forecast, null);
  assert.equal(archive.reference_balance_mm, null);
  const opposing = {
    ...complete,
    data: {
      ...complete.data,
      daily: {
        ...complete.data.daily,
        precipitation_sum: Array(7).fill(3),
        temperature_2m_min: Array(7).fill(28),
        temperature_2m_max: Array(7).fill(23),
      },
    },
  };
  const withOpposing = await assessFarm(input, {
    ...deps,
    intelligence: async (path) => (path === "/weather" ? opposing : { status: "unavailable" }),
  });
  assert.equal(withOpposing.sources.weather.forecast.temperature_2m_min, undefined);
  assert.equal(withOpposing.sources.weather.reference_balance_mm, -14);
  assert.equal(withOpposing.crop_water.rainfall_minus_crop_et_mm, 5.25);
  assert.ok(
    withOpposing.findings.some(
      (finding) => finding.title === "The water estimates point in different directions",
    ),
  );
});

test("The backup forecast is used for rain and leaves reference water loss missing", () => {
  const { cropWaterAssessment } = require("../services/cropWater");
  const time = [1, 2, 3, 4, 5, 6, 7].map((day) => `2026-12-0${day}`);
  const at = new Date("2026-12-01T09:00:00Z");
  const backup = {
    status: "available",
    backup: true,
    source: "Backup",
    period_kind: "forecast",
    calendar_timezone: "Asia/Kolkata",
    retrieved_at: "2026-12-01T07:00:00Z",
    valid_until: "2026-12-01T10:15:00Z",
    first_day_from: "2026-12-01T12:30",
    data: {
      daily: {
        time,
        precipitation_sum: Array(7).fill(2),
        et0_fao_evapotranspiration: Array(7).fill(null),
      },
    },
  };
  const result = weatherAssessment(backup, at);
  assert.equal(result.status, "available");
  assert.equal(result.rainfall_mm, 14);
  assert.equal(result.reference_et_mm, null);
  assert.equal(result.reference_balance_mm, null);
  assert.equal(result.first_day_from, "2026-12-01T12:30");
  assert.equal(weatherAssessment({ ...backup, backup: undefined }, at).status, "partial");
  assert.equal(weatherAssessment(backup, new Date("2026-12-01T10:16:00Z")).status, "partial");
  const water = cropWaterAssessment({
    crop: "Rice",
    plantingDate: "2026-11-20",
    stageDurations: [20, 30, 40, 30],
    floodedRiceReference: true,
    daily: backup.data.daily,
  });
  assert.equal(water.status, "unavailable");
  assert.match(water.reason, /reference water loss/);
});

test("A current laboratory pH replaces the regional map estimate", async () => {
  const soil = {
    status: "available",
    source: "Map",
    properties: [{ property: "phh2o", depth: "0-5cm", mean: 6.5, "Q0.05": 5, "Q0.95": 8 }],
  };
  const titles = async (tests) =>
    (
      await assessFarm(
        { ...farm, _id: "test" },
        {
          loadProfile: async () => null,
          loadSavedMarket: async () => null,
          vegetationAssessment: async () => ({ status: "unavailable" }),
          soilTests: async () => tests,
          intelligence: async (path) => (path === "/soil" ? soil : { status: "unavailable" }),
        },
      )
    ).findings.map((item) => item.title);
  const lab = { ph: 7.1, age_days: 100 };
  const mapped = (list) => list.some((title) => title.startsWith("Estimated surface soil pH"));
  assert.equal(mapped(await titles([])), true);
  assert.equal(mapped(await titles([lab])), false);
  assert.equal(mapped(await titles([{ ...lab, voidedAt: new Date() }])), true);
  assert.equal(mapped(await titles([{ ...lab, plotId: "one" }])), true);
  assert.equal(mapped(await titles([{ ...lab, age_days: 5000 }])), true);
});
