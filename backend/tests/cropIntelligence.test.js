const test = require("node:test");
const assert = require("node:assert/strict");
const { assessCropWater } = require("../services/cropIntelligence");

const farm = {
  _id: "test-farm",
  cropType: "Tomato",
  location: { coordinates: [78.05, 9.95] },
};

const profile = {
  crop: "Tomato",
  plantingDate: "2026-11-01",
  stageDurations: [30, 40, 40, 25],
};

const weather = {
  status: "available",
  source: "Test weather fixture",
  data: {
    daily: {
      time: ["2026-12-01", "2026-12-02"],
      precipitation_sum: [1, 0],
      et0_fao_evapotranspiration: [4, 4],
    },
  },
};

test("Saved profile combines with weather data", async () => {
  const result = await assessCropWater(farm, {
    loadProfile: async () => profile,
    fetchWeather: async (coords) => {
      assert.equal(coords.longitude, 78.05);
      assert.equal(coords.latitude, 9.95);
      return weather;
    },
  });

  assert.equal(result.status, "available");
  assert.equal(result.crop_et_mm, 6);
  assert.equal(result.rainfall_minus_crop_et_mm, -5);
  assert.equal(result.weather_source, weather.source);
});

test("Missing profile prevents unnecessary provider call", async () => {
  const result = await assessCropWater(farm, {
    loadProfile: async () => null,
    fetchWeather: async () => assert.fail("Unexpected request"),
  });

  assert.equal(result.status, "unavailable");
});

test("Historical crop water uses complete matched Indian archive days and retains provenance", async () => {
  const history = { start_date: "2026-12-01", end_date: "2026-12-02" };
  const archive = {
    ...weather,
    period_kind: "archive",
    calendar_timezone: "Asia/Kolkata",
    retrieved_at: "2026-12-12T01:00:00Z",
    cache_hit: true,
  };
  const options = { history, loadProfile: async () => profile, fetchWeather: async () => archive };
  const result = await assessCropWater(farm, options);
  assert.equal(result.status, "available");
  assert.equal(result.period_kind, "archive");
  assert.equal(result.weather_retrieved_at, archive.retrieved_at);
  assert.equal(result.weather_cache_hit, true);
  assert.equal(result.crop_et_mm, 6);
  for (const altered of [
    { ...archive, calendar_timezone: "UTC" },
    { ...archive, period_kind: "forecast" },
    { ...archive, data: { daily: { ...archive.data.daily, time: ["2026-12-02"] } } },
  ]) {
    const withheld = await assessCropWater(farm, { ...options, fetchWeather: async () => altered });
    assert.equal(withheld.status, "unavailable");
    assert.equal(withheld.crop_et_mm, undefined);
  }
});

test("Changed crop invalidates the saved profile", async () => {
  const result = await assessCropWater(
    { ...farm, cropType: "Maize" },
    {
      loadProfile: async () => profile,
      fetchWeather: async () => assert.fail("Unexpected request"),
    },
  );

  assert.equal(result.status, "unavailable");
});

test("Provider failure does not produce invented results", async () => {
  const result = await assessCropWater(farm, {
    loadProfile: async () => profile,
    fetchWeather: async () => {
      throw new Error("offline");
    },
  });

  assert.equal(result.status, "unavailable");
  assert.equal(result.crop_et_mm, undefined);
});

test("Missing weather series is unavailable", async () => {
  const result = await assessCropWater(farm, {
    loadProfile: async () => profile,
    fetchWeather: async () => ({ status: "available", data: {} }),
  });

  assert.equal(result.status, "unavailable");
});

test("Invalid coordinates prevent weather retrieval", async () => {
  const result = await assessCropWater(
    { ...farm, location: { coordinates: [999, 9] } },
    {
      loadProfile: async () => profile,
      fetchWeather: async () => assert.fail("Unexpected request"),
    },
  );

  assert.equal(result.status, "unavailable");
});

test("Reversed Chennai coordinates never reach weather provider", async () => {
  const result = await assessCropWater(
    { ...farm, location: { coordinates: [13.0827, 80.2707] } },
    {
      loadProfile: async () => profile,
      fetchWeather: async () => assert.fail("Unexpected provider request"),
    },
  );

  assert.equal(result.status, "unavailable");
});

test("Unsupported regional coordinates are rejected", async () => {
  const result = await assessCropWater(
    { ...farm, location: { coordinates: [77.2, 28.6] } },
    {
      loadProfile: async () => profile,
      fetchWeather: async () => assert.fail("Unexpected provider request"),
    },
  );

  assert.equal(result.status, "unavailable");
});
