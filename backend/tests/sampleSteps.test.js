const test = require("node:test");
const assert = require("node:assert/strict");
const { sampleSteps } = require("../services/demo");

test("Sample order steps fall on separate days, in order, ending on the stored day", () => {
  const at = new Date("2026-12-28T22:42:00Z");
  const { events, listed } = sampleSteps(
    ["reserved", "dispatched", "received"].map((status) => ({ status, at })),
    at,
  );
  const times = [listed, ...events.map((event) => event.at)].map(Number);
  assert.deepEqual(
    times,
    [...times].sort((a, b) => a - b),
  );
  assert.equal(new Set(times.map((time) => Math.floor(time / 86400000))).size, 4);
  assert.equal(times.at(-1), +at);
  assert.deepEqual(sampleSteps([], at), { events: [], listed: at });
});
