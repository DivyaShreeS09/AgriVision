const { test } = require("node:test");
const assert = require("node:assert/strict");
const { contained, summary, csv, requestHash } = require("../services/farmLedger");
test("plot containment rejects an edge crossing a concave exclusion even when vertices are inside", () => {
  const parent = [
    [0, 0],
    [4, 0],
    [4, 4],
    [3, 4],
    [3, 1],
    [1, 1],
    [1, 4],
    [0, 4],
    [0, 0],
  ];
  assert.equal(
    contained(parent, [
      [0.2, 2],
      [3.8, 2],
      [2, 0.2],
      [0.2, 2],
    ]),
    false,
  );
  assert.equal(
    contained(parent, [
      [0, 0],
      [4, 0],
      [4, 0.5],
      [0, 0.5],
      [0, 0],
    ]),
    true,
  );
  assert.equal(
    contained(parent, [
      [5, 0],
      [6, 0],
      [6, 1],
      [5, 0],
    ]),
    false,
  );
});
const event = (kind, amountPaise, quantity, extra = {}) => ({
  kind,
  amountPaise,
  quantity,
  date: "2026-01-02",
  recordedAt: new Date("2026-01-02T12:00:00Z"),
  ...extra,
});
test("recorded accounting excludes voids, distinguishes fixed costs and withholds unsupported margins", () => {
  const s = {
    areaHa: 2,
    events: [
      event("expense", 10000, undefined, { costClass: "variable" }),
      event("expense", 5000, undefined, { costClass: "fixed" }),
      event("expense", 900000, undefined, { costClass: "fixed", voidedAt: new Date() }),
      event("harvest", undefined, 100),
      event("sale", 25000, 80),
    ],
  };
  const incomplete = summary(s);
  assert.equal(incomplete.expensePaise, 15000);
  assert.equal(incomplete.grossMarginPaise, null);
  assert.equal(incomplete.breakEvenPricePerKgPaise, null);
  const complete = summary({ ...s, expensesComplete: true, receiptsComplete: true });
  assert.equal(complete.grossMarginPaise, 15000);
  assert.equal(complete.netMarginPaise, 10000);
  assert.equal(complete.recordedCostPerKgPaise, 150);
  assert.equal(complete.breakEvenPricePerKgPaise, 150);
  assert.equal(complete.voidCount, 1);
  assert.equal(
    summary({ areaHa: 2, events: [], expensesComplete: true, receiptsComplete: true }).recordedCostPerKgPaise,
    null,
  );
  assert.ok(
    summary({ areaHa: 1, events: [event("sale", 100, 5)] }).warnings.some((w) =>
      w.startsWith("Sales quantity"),
    ),
  );
});
test("export is UTF-8 bilingual, preserves incomplete status and prevents spreadsheet formula execution", () => {
  const s = {
    name: '=HYPERLINK("example")',
    areaHa: 1,
    events: [event("expense", 100, undefined, { note: "\t=1+1", costClass: "variable" })],
  };
  assert.ok(csv(s, "en").startsWith("\uFEFF"));
  assert.ok(csv(s, "en").includes("'=HYPERLINK"));
  assert.ok(csv(s, "en").includes("'\t=1+1"));
  assert.ok(csv(s, "ta").includes("செலவுகள் முழுமையானதா"));
  assert.ok(csv(s, "ta").includes("பதிவு செய்த மதிப்புகள் மட்டும்"));
});
test("request fingerprints are order independent but reject changed nested crop values", () => {
  assert.equal(
    requestHash({ name: "A", crops: [{ crop: "Rice", variety: "A" }] }),
    requestHash({ crops: [{ variety: "A", crop: "Rice" }], name: "A" }),
  );
  assert.notEqual(
    requestHash({ crops: [{ crop: "Rice", variety: "A" }] }),
    requestHash({ crops: [{ crop: "Rice", variety: "B" }] }),
  );
});
