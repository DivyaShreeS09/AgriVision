const test = require("node:test");
const assert = require("node:assert/strict");
const CommodityPrice = require("../models/CommodityPrice");
const { storeCommodityPage } = require("../services/commodityStorage");

test("Store valid Indian reporting dates after local midnight and reject the next day", async (t) => {
  t.mock.method(CommodityPrice, "init", async () => {});
  const write = t.mock.method(CommodityPrice, "bulkWrite", async () => {});
  const current = {
    state: "Tamil Nadu",
    district: "Madurai",
    market: "Fixture market",
    commodity: "Rice",
    variety: "Common",
    grade: "FAQ",
    observed_date: "2026-12-06",
    min_price: 2000,
    modal_price: 2500,
    max_price: 3000,
  };
  const result = await storeCommodityPage(
    {
      status: "available",
      unit: "INR/quintal",
      records: [current, { ...current, observed_date: "2026-12-07" }],
    },
    { state: "Tamil Nadu" },
    new Date("2026-12-05T18:45:00Z"),
  );
  assert.deepEqual(result.records, [current]);
  assert.equal(write.mock.calls[0].arguments[0].length, 1);
  assert.equal(write.mock.calls[0].arguments[0][0].updateOne.filter.observed_date, "2026-12-06");
});
