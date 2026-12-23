const test = require("node:test");
const assert = require("node:assert/strict");
const { historicalForecast } = require("../services/commodityForecast");
test("commodity forecasts require fresh comparable consecutive dates and hold out later evaluation days", () => {
  assert.equal(historicalForecast([]).status, "unavailable");
  const day = 86400000;
  const now = new Date("2026-12-03T19:00:00Z");
  const localToday = Date.parse("2026-12-04");
  const rows = Array.from({ length: 36 }, (_, index) => ({
    observed_date: new Date(localToday - (36 - index) * day).toISOString().slice(0, 10),
    modal_price: 2000 + index * 5,
  }));
  const forecast = historicalForecast(rows, now);
  assert.equal(forecast.status, "available");
  assert.equal(forecast.method, "persistence");
  assert.equal(forecast.evaluation_samples, 9);
  assert.equal(forecast.mae.persistence, 5);
  assert.equal(forecast.mae.weekly_naive, 35);
  assert.equal(forecast.date, "2026-12-04");
  assert.equal(forecast.absolute_error_p90, 5);
  assert.equal(
    historicalForecast(
      rows.filter((_, index) => index % 2 === 0),
      now,
    ).status,
    "unavailable",
  );
  assert.equal(historicalForecast(rows.slice(0, -1), now).status, "unavailable");
  assert.equal(historicalForecast([...rows, rows.at(-1)], now).status, "unavailable");
  assert.equal(
    historicalForecast([...rows, { observed_date: "2026-12-05", modal_price: 2000 }], now).status,
    "unavailable",
  );
});
