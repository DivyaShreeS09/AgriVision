const { test } = require("node:test");
const assert = require("node:assert/strict");
const { briefItems, progressive, farmBrief } = require("../services/farmBrief");

const time = [
  "2026-12-22",
  "2026-12-23",
  "2026-12-24",
  "2026-12-25",
  "2026-12-26",
  "2026-12-27",
  "2026-12-28",
];
const weather = (rain, high = 31) => ({
  status: "available",
  source: "Model",
  retrieved_at: "2026-12-22T06:00:00Z",
  rainfall_mm: rain.reduce((a, b) => a + b, 0),
  reference_et_mm: 33,
  forecast: {
    time,
    precipitation_sum: rain,
    temperature_2m_max: time.map(() => high),
    temperature_2m_min: time.map(() => 22),
  },
});
const codes = (sources, extra = {}) => briefItems({ sources, ...extra }).map((item) => item.code);

test("Brief puts field checks before information and keeps rain thresholds exact", () => {
  assert.deepEqual(codes({ weather: weather([0, 0, 0, 0, 0, 0, 0]) }).slice(0, 1), ["dry_week"]);
  assert.ok(codes({ weather: weather([0, 0, 2.5, 0, 0, 0, 0]) }).includes("rain_coming"));
  assert.ok(codes({ weather: weather([0, 0, 2.4, 0, 0, 0, 0]) }).includes("dry_week"));
  assert.equal(codes({ weather: weather([0, 64.5, 0, 0, 0, 0, 0]) })[0], "heavy_rain");
  assert.ok(codes({ weather: weather([5, 0, 0, 0, 0, 0, 0], 40) }).includes("hot_day"));
  const mixed = briefItems({
    sources: {
      weather: weather([0, 0, 0, 0, 0, 0, 0]),
      soil: { status: "unavailable" },
      market: { status: "unavailable" },
    },
  });
  assert.equal(mixed[0].tone, "act");
  assert.equal(mixed.at(-1).tone, "info");
});

test("Pending or missing evidence never becomes a finding", () => {
  const pending = { status: "pending", reason: "Still loading." };
  assert.deepEqual(
    codes(
      { weather: pending, vegetation: pending, market: pending, soil: pending },
      { uncertainty: { crop_context_withheld: true } },
    ),
    [],
  );
});

test("Greenness findings follow the same-sensor change and image age", () => {
  const image = (ndvi) => ({
    status: "available",
    source: "S2",
    evidence: {
      ndvi: { status: "available", value: 0.5, coverage: 0.97, date: "2026-12-14", age_days: 8, ...ndvi },
    },
  });
  assert.ok(
    codes({ vegetation: image({ change: { previous_date: "2026-12-01", difference: -0.1 } }) }).includes(
      "greenness_fell",
    ),
  );
  assert.ok(
    codes({ vegetation: image({ change: { previous_date: "2026-12-01", difference: -0.09 } }) }).includes(
      "greenness",
    ),
  );
  assert.ok(codes({ vegetation: image({ status: "stale", age_days: 31 }) }).includes("image_old"));
});

test("A greenness change is read with the crop stage, a recorded harvest and the images before it", () => {
  const found = (ndvi, extra) =>
    briefItems({
      sources: {
        vegetation: {
          status: "available",
          evidence: {
            ndvi: {
              status: "available",
              value: 0.5,
              coverage: 0.9,
              date: "2026-12-14",
              age_days: 3,
              ...ndvi,
            },
          },
        },
      },
      ...extra,
    }).find((item) => item.category === "vegetation");
  const change = { previous_date: "2026-12-04", difference: -0.12 },
    harvest = [{ recent_records: [{ kind: "harvest", date: "2026-12-10" }] }];
  assert.equal(found({ change }).tone, "act");
  assert.equal(found({ change }, { crop_development: { stage: "Development" } }).tone, "act");
  assert.equal(found({ change }, { crop_development: { stage: "Late-season" } }).tone, "watch");
  assert.equal(found({ change }, { lifecycle: harvest }).values.harvested, "2026-12-10");
  // Two small steps the same way are one real change.
  const run = { previous_date: "2026-11-24", difference: -0.14, images: 3 },
    slow = found({ change: { ...change, difference: -0.07 }, run });
  assert.deepEqual([slow.code, slow.values.images, slow.values.since], ["greenness_fell", 3, "2026-11-24"]);
});

test("A price elsewhere is compared only for the same day, variety and grade", () => {
  const market = {
    status: "available",
    source: "M",
    report_date: "2026-12-22",
    age_days: 0,
    comparable_groups: [
      [
        {
          market: "Melur",
          variety: "Deshi",
          grade: "Local",
          modal_price_per_kg: 22,
          min_price_per_kg: 20,
          max_price_per_kg: 25,
        },
      ],
    ],
  };
  const row = {
    market: "X",
    district: "Salem",
    variety: "Deshi",
    grade: "Local",
    observed_date: "2026-12-22",
    modal_price: 3000,
  };
  const other = (records) =>
    briefItems(
      { farm: { district: "Madurai" }, sources: { market } },
      { state: { status: "available", records } },
    ).find((i) => i.code === "market_price").values.elsewhere;
  assert.equal(other([row]).price, 30);
  assert.equal(
    other([
      { ...row, grade: "A" },
      { ...row, variety: "Hybrid" },
      { ...row, observed_date: "2026-12-21" },
      { ...row, district: "MADURAI" },
    ]),
    null,
  );
});

test("Slow providers are reported as loading, shared between polls, and failures are not retried at once", async () => {
  let calls = 0,
    release;
  const slow = () => {
    calls++;
    return new Promise((resolve) => {
      release = resolve;
    });
  };
  const pending = new Set(),
    memory = new Map(),
    fetch = progressive(10, pending, slow, memory);
  assert.equal((await fetch("/weather", { a: 1 })).status, "pending");
  assert.equal((await fetch("/weather", { a: 1 })).status, "pending");
  assert.equal(calls, 1);
  assert.deepEqual([...pending], ["weather"]);
  release({ status: "unavailable", reason: "down" });
  assert.equal((await fetch("/weather", { a: 1 })).reason, "down");
  assert.equal((await fetch("/weather", { a: 1 })).reason, "down");
  assert.equal(calls, 1);
  void fetch("/weather", { a: 2 });
  assert.equal(calls, 2, "another field never receives this field's answer");
});

test("A brief for an unsupported field returns the reason instead of findings", async () => {
  const result = await farmBrief(
    { id: "x", cropType: "Rice" },
    {
      assess: async () => ({ status: "unavailable", reason: "Confirm the district." }),
      request: async () => ({ status: "unavailable" }),
      memory: new Map(),
    },
  );
  assert.equal(result.reason, "Confirm the district.");
  assert.deepEqual(result.items, []);
});
test("a soil service asking for a pause is tried again, not reported as missing", async () => {
  const memory = new Map(),
    pending = new Set();
  let calls = 0;
  const fetch = progressive(
    200,
    pending,
    async () => {
      calls++;
      throw new Error("Soil provider rate limit; retry after 13 seconds");
    },
    memory,
  );
  await assert.rejects(fetch("/soil", {}));
  await assert.rejects(fetch("/soil", {}));
  assert.equal(calls, 1);
  assert.ok(pending.has("soil"));
  [...memory.values()][0].done -= 15000;
  await assert.rejects(fetch("/soil", {}));
  assert.equal(calls, 2);
});
test("a plain field record is still matched to its saved images", async () => {
  let asked;
  await farmBrief(
    { _id: "field-1", cropType: "Rice" },
    {
      assess: async (farm) => {
        asked = farm.id;
        return { status: "unavailable" };
      },
      request: async () => ({ status: "unavailable" }),
      memory: new Map(),
    },
  );
  assert.equal(asked, "field-1");
});
test("a recorded laboratory soil test replaces the map estimate", () => {
  const assessment = {
    sources: { soil: { status: "available", properties: [{ property: "phh2o", mean: 6.5 }] } },
  };
  const soil = (test) => briefItems(assessment, { test }).filter((item) => item.category === "soil");
  assert.deepEqual(
    soil(null).map((item) => item.code),
    ["soil_estimate"],
  );
  const [item, ...rest] = soil({ ph: 5.4, laboratory: "District", sampleDate: "2026-10-01" });
  assert.equal(rest.length, 0);
  assert.equal(item.code, "soil_test");
  assert.equal(item.values.ph, 5.4);
  assert.equal(item.date, "2026-10-01");
});
