const test = require("node:test");
const assert = require("node:assert/strict");

const { analyzeActivity } = require("../services/marketplaceIntelligence");

const now = new Date("2026-12-02T12:00:00Z");

function order(status, quantityKg, at = "2026-12-01") {
  return {
    status,
    quantityKg,
    events: [{ status: "reserved", at }],
  };
}

function listing(overrides = {}) {
  return {
    cropName: "Tomato",
    unit: "kg",
    status: "available",
    quantity: 100,
    orders: [],
    ...overrides,
  };
}

test("Empty marketplace remains unavailable", () => {
  const result = analyzeActivity([], now);
  assert.equal(result.status, "unavailable");
  assert.equal(result.regional_demand.status, "unavailable");
});

test("Inventory does not imply demand", () => {
  const result = analyzeActivity([listing()], now);
  assert.equal(result.crops[0].available_kg, 100);
  assert.equal(result.crops[0].non_cancelled_kg, 0);
});

test("Fulfillment states remain distinct", () => {
  const result = analyzeActivity(
    [
      listing({
        orders: [
          order("reserved", 10),
          order("dispatched", 20),
          order("received", 30),
          order("cancelled", 40),
        ],
      }),
    ],
    now,
  );

  const row = result.crops[0];

  assert.equal(row.reserved_kg, 10);
  assert.equal(row.dispatched_kg, 20);
  assert.equal(row.received_kg, 30);
  assert.equal(row.cancelled_kg, 40);
  assert.equal(row.non_cancelled_kg, 60);
  assert.equal(row.cancellation_share, 0.4);
});

test("Old reservations are excluded", () => {
  const result = analyzeActivity([listing({ orders: [order("received", 20, "2026-10-01")] })], now);

  assert.equal(result.crops[0].orders, 0);
});

test("Future reservations are excluded", () => {
  const result = analyzeActivity([listing({ orders: [order("reserved", 20, "2026-12-10")] })], now);

  assert.equal(result.crops[0].orders, 0);
});

test("Legacy units are not interpreted as kilograms", () => {
  const result = analyzeActivity([listing({ unit: undefined })], now);

  assert.equal(result.status, "unavailable");
});

test("Delisted inventory is not available stock", () => {
  const result = analyzeActivity([listing({ status: "delisted" })], now);

  assert.equal(result.crops[0].available_kg, 0);
});

test("Crop names are normalized before aggregation", () => {
  const result = analyzeActivity([listing(), listing({ cropName: " TOMATO ", quantity: 50 })], now);

  assert.equal(result.crops.length, 1);
  assert.equal(result.crops[0].available_kg, 150);
});

test("Invalid quantities are excluded", () => {
  const result = analyzeActivity(
    [listing({ orders: [order("received", -10), order("reserved", NaN)] })],
    now,
  );

  assert.equal(result.crops[0].orders, 0);
});

test("Simulated activity never becomes regional demand", () => {
  const result = analyzeActivity([listing({ orders: [order("received", 1000)] })], now);

  assert.equal(result.simulation, true);
  assert.equal(result.regional_demand.status, "unavailable");
});
