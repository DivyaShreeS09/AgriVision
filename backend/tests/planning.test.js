const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { parseFeed, istTime, officialAlerts } = require("../services/officialAlerts");
const { rateSoil } = require("../services/soilRating"),
  { assessSuitability, score, rotation, requirement } = require("../services/cropSuitability");
const { resourceIndicators } = require("../services/resourceIndicators"),
  { summary } = require("../services/farmLedger");
const schemes = require("../data/schemes.json"),
  pests = require("../data/pests.json");
const row = (over = {}) => ({
  identifier: "1234567890",
  effective_start_time: "Tue Dec 22 17:30:00 IST 2026",
  effective_end_time: "Tue Dec 22 23:30:00 IST 2026",
  area_description: "Madurai, Theni districts of Tamil Nadu",
  warning_message: "Heavy rain likely",
  disaster_type: "Rain",
  severity: "WATCH",
  severity_level: "Likely",
  alert_source: "Tamil Nadu SDMA",
  actual_lang: "en",
  ...over,
});
test("official alerts keep only dated Tamil Nadu warnings", () => {
  assert.equal(istTime("Tue Dec 22 17:30:00 IST 2026"), "2026-12-22T12:00:00.000Z");
  assert.equal(istTime("soon"), null);
  const parsed = parseFeed([
    row(),
    row({ identifier: "2222222", area_description: "Salem", alert_source: "Odisha SDMA" }),
    row({ identifier: "333333", effective_end_time: "?" }),
    row({ identifier: "<x>" }),
  ]);
  assert.deepEqual(
    parsed.map((a) => a.id),
    ["1234567890"],
  );
  assert.deepEqual(parsed[0].districts, ["Madurai", "Theni"]);
  assert.throws(() => parseFeed({}));
});
test("expired alerts are hidden even when the saved copy still lists them", async () => {
  const load = async () => ({
    status: "available",
    alerts: parseFeed([
      row(),
      row({ identifier: "7777777", area_description: "Salem district of Tamil Nadu" }),
    ]),
  });
  const live = await officialAlerts("Madurai", new Date("2026-12-22T13:00:00Z"), load);
  assert.deepEqual(
    live.alerts.map((a) => a.relevance),
    ["your_district", "other_district"],
  );
  assert.equal((await officialAlerts("Madurai", new Date("2026-12-22T19:00:00Z"), load)).alerts.length, 0);
  const down = await officialAlerts("Madurai", new Date(), async () => {
    throw new Error("x");
  });
  assert.equal(down.status, "unavailable");
});
test("soil ratings follow the printed TNAU class limits", () => {
  assert.deepEqual(
    rateSoil({
      ph: 5.9,
      organicCarbonPct: 0.5,
      nitrogenKgHa: 239,
      phosphorusKgHa: 22.1,
      potassiumKgHa: 280,
      ecDsM: 4.1,
    }),
    {
      organicCarbonPct: "medium",
      nitrogenKgHa: "low",
      phosphorusKgHa: "high",
      potassiumKgHa: "medium",
      ph: "acid",
      ecDsM: "injurious",
    },
  );
  assert.equal(rateSoil({ ph: 8.7 }).ph, "unrated");
  assert.deepEqual(rateSoil({}), {});
});
test("suitability uses the weakest known factor and never hides a missing one", () => {
  assert.equal(score(15, [10, 20, 30, 40]), 50);
  assert.equal(score(10, [10, 20, 30, 40]), 0);
  assert.equal(score(null, [1, 2, 3, 4]), null);
  const climate = { mean_temperature_c: Array(12).fill(27), rain_mm_per_day: Array(12).fill(0) };
  const dry = assessSuitability({
    climate,
    ph: null,
    phBasis: "missing",
    sowingMonth: 12,
    irrigated: false,
  }).find((c) => c.key === "rice");
  const wet = assessSuitability({
    climate,
    ph: null,
    phBasis: "missing",
    sowingMonth: 12,
    irrigated: true,
  }).find((c) => c.key === "rice");
  assert.equal(dry.score, 0);
  assert.deepEqual(dry.limiting, ["rainfall"]);
  assert.ok(wet.score > dry.score);
  assert.equal(wet.factors.ph.score, null);
  assert.ok(wet.water_gap_mm > 0);
  // "I can irrigate" is a condition to meet, not proof of enough water.
  assert.equal(wet.verdict, "conditional");
  assert.equal(wet.rain_only_score, 0);
  const fields = (extra) =>
    assessSuitability({
      climate,
      ph: 6,
      phBasis: "modeled_estimate",
      sowingMonth: 12,
      irrigated: true,
      ...extra,
    });
  const rice26 = (extra) => fields(extra).find((c) => c.key === "rice");
  const some = rice26({ waterMm: wet.water.minimum_mm + 100 });
  assert.equal(some.conditional, false);
  assert.ok(some.score > 0 && some.score < 40);
  assert.equal(some.verdict, "poor");
  assert.deepEqual(some.limiting, ["rainfall"]);
  assert.equal(rice26({ waterMm: 5000 }).verdict, "good");
  assert.equal(rice26({ waterMm: 5000, ph: null }).verdict, "incomplete");
  const unsure = rice26({ waterMm: 5000, phRange: [4, 8.5] });
  assert.ok(unsure.score_range[0] < unsure.score && unsure.score_range[1] >= unsure.score);
  const rice = requirement("Paddy");
  assert.equal(rotation(rice, "rice").status, "repeat");
  assert.equal(rotation(rice, "maize").status, "same_family");
  assert.equal(rotation(requirement("blackgram"), "rice").status, "legume_break");
  assert.equal(rotation(rice, "unknown crop").status, "unknown");
});
test("resource ratios are withheld until every irrigation has a volume", () => {
  const base = {
    _id: "a",
    name: "S",
    startDate: "2026-01-01",
    areaHa: 2,
    mode: "sole",
    crops: [{ crop: "Rice" }],
    events: [
      { kind: "irrigation", quantity: 50, unit: "mm" },
      { kind: "harvest", quantity: 4000, unit: "kg" },
      { kind: "loss", quantity: 200, unit: "kg" },
    ],
  };
  const full = resourceIndicators(base);
  assert.equal(full.irrigation.recorded_m3, 1000);
  assert.equal(full.water_productivity_kg_m3, 4);
  assert.equal(full.yield_kg_ha, 2000);
  assert.equal(full.post_harvest_loss.percent, 5);
  const part = resourceIndicators({ ...base, events: [...base.events, { kind: "irrigation" }] });
  assert.equal(part.water_productivity_kg_m3, null);
  assert.equal(part.irrigation.recorded_m3, 1000);
  assert.equal(resourceIndicators({ ...base, mode: "intercrop" }).yield_kg_ha, null);
  assert.equal(
    resourceIndicators({ ...base, events: [{ kind: "harvest", quantity: 10 }] }).post_harvest_loss.percent,
    null,
  );
  const ledger = summary({
    ...base,
    events: [
      { kind: "harvest", quantity: 10 },
      { kind: "sale", quantity: 8, amountPaise: 1 },
      { kind: "loss", quantity: 4 },
    ],
  });
  assert.equal(ledger.lossKg, 4);
  assert.ok(ledger.warnings.some((w) => w.includes("losses together")));
});
test("reference entries carry a source, a date and both languages", () => {
  for (const s of schemes.schemes) {
    assert.match(s.source_url, /^https?:\/\//);
    assert.match(s.link, /^https?:\/\//);
    if (s.evidence === "read")
      for (const k of ["benefit", "eligibility", "limits"])
        assert.ok(s[k].en && /[\u0b80-\u0bff]/.test(s[k].ta), s.id + k);
    else assert.equal(s.benefit, null);
  }
  for (const p of Object.values(pests.crops).flat()) {
    assert.ok(p.url.includes("tnau.ac.in"));
    assert.equal(p.steps.en.length, p.steps.ta.length);
    assert.ok(p.signs.en && /[\u0b80-\u0bff]/.test(p.signs.ta), p.id);
    assert.ok(p.threshold === null || (p.threshold.en && p.threshold.ta), p.id);
    // Guidance may name traps and field steps, never a chemical dose.
    assert.doesNotMatch(p.steps.en.join(" "), /\b(ml|gram|spray|insecticide)\b/i);
  }
});

test("storage guide separates dry grain, fresh produce and unsupported crops", () => {
  const { storageGuide } = require("../services/storageGuide");
  assert.deepEqual(storageGuide("Paddy").moisture_percent, [10, 12]);
  assert.deepEqual(storageGuide("groundnut").moisture_percent, [7, 9]);
  assert.equal(storageGuide("Tomato").conditions.length, 2);
  for (const crop of ["cotton", "constructor", undefined]) assert.equal(storageGuide(crop).kind, "none");
});

test("district yield history uses official names, names a former district and never guesses", () => {
  const { yieldHistory } = require("../services/yieldHistory");
  const trichy = yieldHistory("Paddy", "Trichy");
  assert.equal(trichy.recorded_district, "Tiruchirappalli");
  assert.ok(trichy.low <= trichy.median && trichy.median <= trichy.high && trichy.milled);
  assert.equal(yieldHistory("rice", "Tenkasi").recorded_district, "Tenkasi");
  assert.ok(yieldHistory("Black gram", "Thanjavur").median > 0);
  assert.equal(trichy.period[1], 2024);
  assert.equal(yieldHistory("rice", "Chennai").status, "unavailable");
  assert.equal(yieldHistory("tomato", "Madurai").status, "unavailable");
});
