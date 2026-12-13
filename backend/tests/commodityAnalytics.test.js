const test = require("node:test");
const assert = require("node:assert/strict");
const { marketAnalytics } = require("../services/commodityAnalytics");

const row = (date,price) => ({
  observed_date: date,
  modal_price: price
});

test("Empty market history remains unavailable",()=>{
  assert.equal(marketAnalytics([]).status,"unavailable");
});

test("Market statistics use observed modal prices",()=>{
  const result = marketAnalytics([
    row("2026-11-01",1000),
    row("2026-11-02",2000),
    row("2026-11-03",3000)
  ]);

  assert.equal(result.minimum_modal_price,1000);
  assert.equal(result.maximum_modal_price,3000);
  assert.equal(result.mean_modal_price,2000);
  assert.equal(result.median_modal_price,2000);
  assert.equal(result.latest_modal_price,3000);
  assert.equal(result.observed_change_percent,200);
  assert.equal(result.coverage_percent,100);
});

test("Missing dates are not interpolated",()=>{
  const result = marketAnalytics([
    row("2026-11-01",1000),
    row("2026-11-03",2000)
  ]);

  assert.equal(result.reported_dates,2);
  assert.equal(result.calendar_span_days,3);
  assert.equal(result.missing_dates,1);
  assert.equal(result.consecutive_change_samples,0);
  assert.equal(result.daily_change_volatility_percent,null);
});

test("Insufficient forecast evidence remains unavailable",()=>{
  const result = marketAnalytics([
    row("2026-11-01",1000),
    row("2026-11-02",2000)
  ]);

  assert.equal(result.forecast_ready,false);
  assert.equal(result.additional_dates_required,28);
});

test("Zero starting price does not cause infinite percentage",()=>{
  const result = marketAnalytics([
    row("2026-11-01",0),
    row("2026-11-02",2000)
  ]);

  assert.equal(result.observed_change_percent,null);
  assert.equal(result.consecutive_change_samples,0);
});

test("Single observation does not imply a price trend",()=>{
  const result = marketAnalytics([
    row("2026-11-01",2000)
  ]);

  assert.equal(result.observed_change_percent,null);
  assert.equal(result.daily_change_volatility_percent,null);
  assert.equal(result.median_modal_price,2000);
});

test("Unsorted observations are evaluated chronologically",()=>{
  const result = marketAnalytics([
    row("2026-11-03",3000),
    row("2026-11-01",1000),
    row("2026-11-02",2000)
  ]);

  assert.equal(result.latest_modal_price,3000);
  assert.equal(result.first_reported_date,"2026-11-01");
  assert.equal(result.last_reported_date,"2026-11-03");
  assert.equal(result.consecutive_change_samples,2);
});
