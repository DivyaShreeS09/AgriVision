const test = require("node:test");
const assert = require("node:assert/strict");

const { discoveryWindow, advanceHistory } = require("../services/satelliteCollection");

const now = new Date("2026-12-02T12:00:00Z");

test("Initial discovery prioritizes recent observations", () => {
  const window = discoveryWindow({}, now);

  assert.equal(window.start_date, "2026-11-19");
  assert.equal(window.end_date, "2026-12-02");
});

test("Historical discovery advances without overlapping dates", () => {
  const first = discoveryWindow({}, now);
  const progress = advanceHistory({}, first, now);
  const second = discoveryWindow(progress.fields, now);

  assert.equal(second.end_date, "2026-11-18");
  assert.equal(second.start_date, "2026-11-05");
  assert.equal(progress.delay, 0);
});

test("Historical acquisition stops at the configured floor", () => {
  const job = {
    historyStart: new Date("2026-06-06T00:00:00Z"),
    historyCursor: new Date("2026-06-10T00:00:00Z"),
  };

  const window = discoveryWindow(job, now);
  assert.equal(window.start_date, "2026-06-06");

  const progress = advanceHistory(job, window, now);
  assert.equal(progress.fields.historyCompleted, true);
  assert.equal(progress.delay, 86400000);
});

test("Completed backfill resumes recent daily discovery", () => {
  const job = { historyCompleted: true };
  const window = discoveryWindow(job, now);

  assert.equal(window.start_date, "2026-11-19");
  assert.equal(window.end_date, "2026-12-02");
  assert.equal(advanceHistory(job, window, now).delay, 86400000);
});

test("Historical cursor remains bounded across restarts", () => {
  let job = {};
  const dates = new Set();

  for (let i = 0; i < 20; i++) {
    const window = discoveryWindow(job, now);

    for (let t = Date.parse(window.start_date); t <= Date.parse(window.end_date); t += 86400000) {
      assert.ok(!dates.has(t), "Overlapping discovery window");
      dates.add(t);
    }

    const progress = advanceHistory(job, window, now);
    job = { ...job, ...progress.fields };

    if (job.historyCompleted) break;
  }

  assert.equal(job.historyCompleted, true);
  assert.equal(dates.size, 180);
  assert.equal(job.historicalWindows, 13);
});
