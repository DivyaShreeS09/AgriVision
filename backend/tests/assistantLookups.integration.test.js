const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const mongoose = require("mongoose");
const { indianDate } = require("../services/localDates");
const { gather } = require("../services/assistantEvidence");
const { understand } = require("../services/assistantPlan");

const farm = {
  _id: new mongoose.Types.ObjectId(),
  farmName: "Test field",
  cropType: "Paddy",
  district: "Thanjavur",
  area: 2,
};
const row = (tool, measure, crop = null) => ({ tool, measure, crop, district: null, from: null, to: null });
const read = async (lookup, userId) =>
  (await gather({ lookups: [lookup], question: "" }, { farm, userId })).results[0];

test("Statewide prices, planned meetings and the part of a field to visit come from records", async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/agrivision_test_" + randomBytes(8).toString("hex"), {
    serverSelectionTimeoutMS: 4000,
  });
  try {
    const Price = require("../models/CommodityPrice"),
      today = indianDate(),
      report = (market, modal, more = {}) => ({
        state: "Tamil Nadu",
        district: "Salem",
        market,
        commodity: "Tomato",
        variety: "Local",
        grade: "FAQ",
        observed_date: today,
        min_price: modal,
        modal_price: modal,
        max_price: modal,
        retrievedAt: new Date(),
        ...more,
      });
    await Price.insertMany([
      report("A", 2000),
      report("B", 3500),
      report("C", 1200),
      // Dearest of all, but long out of date.
      report("D", 9000, { observed_date: "2026-01-01" }),
    ]);
    const high = await read(row("market", "highest", "Tomato")),
      low = await read(row("market", "lowest", "Tomato"));
    assert.equal(high.failed, undefined);
    assert.match(high.facts[1].en, /^B, Salem.*₹35 per kg/);
    assert.match(low.facts[1].en, /^C, Salem.*₹12 per kg/);
    assert.ok(!high.facts.some((f) => f.en.startsWith("D,")));

    const User = require("../models/User"),
      Meeting = require("../models/Meeting"),
      me = new mongoose.Types.ObjectId(),
      other = new mongoose.Types.ObjectId();
    await User.collection.insertMany([
      { _id: me, name: "Farmer", email: "a@example.test" },
      { _id: other, name: "Trader", email: "b@example.test" },
    ]);
    const soon = Date.now() + 86400000,
      meeting = { startTime: new Date(soon), endTime: new Date(soon + 3600000) };
    await Meeting.create([
      { ...meeting, title: "Harvest call", organizer: other, participants: [me, other] },
      { ...meeting, title: "Private talk", organizer: other, participants: [other] },
    ]);
    const planned = await read(row("meetings", "summary"), String(me));
    assert.equal(planned.facts.length, 1, "someone else's meeting must stay private");
    assert.match(planned.facts[0].en, /^Harvest call: .*Taking part: Farmer, Trader\.$/);

    const Preview = require("../models/SatellitePreview"),
      scene = (acquired_at, NDVI) =>
        Preview.collection.insertOne({
          farmId: farm._id,
          metadata: { acquired_at, provider: "fixture", indices: { NDVI } },
        });
    await scene("2026-12-01T05:00:00Z", { valid_coverage: 1, valid_pixels: 200, p10: 0.3, p90: 0.7 });
    // Newer, but it saw one pixel of the field.
    await scene("2026-12-20T05:00:00Z", { valid_coverage: 0.01, valid_pixels: 1, p10: 0.1, p90: 0.9 });
    const where = await read(row("satellite", "where"));
    assert.match(where.facts[0].en, /^On 2026-12-01 .* 0\.3 to 0\.7 .*Where to look/);
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});

test("Best-price, planting-date and future-harvest questions are read by rule when the model misses them", async () => {
  const planned = async (question, lookup, english = question) =>
    (
      await understand({ question, previous: "", farm, userId: "u" }, async () => ({
        value: { question: english, kind: "records", refuse: "none", lookups: [lookup], calculation: null },
      }))
    ).plan;
  const market = { tool: "market", measure: "summary", crop: "Tomato" };
  assert.equal((await planned("Where does tomato fetch the most?", market)).lookups[0].measure, "highest");
  assert.equal((await planned("தக்காளிக்கு எங்கே அதிக விலை?", market)).lookups[0].measure, "highest");
  assert.equal(
    (await planned("Best price for tomato in Salem?", { ...market, district: "Salem" })).lookups[0].measure,
    "summary",
  );
  const nursery = await planned(
    "நாற்று நட்டது எந்த நாள்?",
    { tool: "diary", measure: "last", item: "seedling" },
    "On which day were the seedlings planted?",
  );
  assert.ok(nursery.lookups.some((l) => l.tool === "diary" && l.activity === "planting" && !l.item));
  const seen = { tool: "satellite", measure: "summary" };
  for (const q of ["Which side of my field looks weakest?", "என் வயலில் எந்தப் பக்கம் பசுமை குறைவு?"])
    assert.equal((await planned(q, seen)).lookups[0].measure, "where", q);
  assert.equal((await planned("How green is my field?", seen)).lookups[0].measure, "summary");
  const choice = { tool: "suitability", measure: "summary", month: 10 };
  const last = (await planned("Samba nadavu ku kadaisi thethi enna?", choice)).lookups[0];
  assert.deepEqual([last.measure, last.month ?? null], ["window", null]);
  assert.equal((await planned("What can I grow in October?", choice)).lookups[0].measure, "summary");
  const seasons = { tool: "seasons", measure: "own_yield" };
  assert.equal((await planned("சம்பாவில் எத்தனை டன் கிடைக்கும்?", seasons)).refuse, "yield_forecast");
  assert.equal((await planned("What did my last harvest give?", seasons)).refuse, "none");
});
