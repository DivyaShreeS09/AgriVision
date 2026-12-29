const { test, beforeEach } = require("node:test"),
  assert = require("node:assert/strict");
const { answer, diaryDraft } = require("../services/assistant"),
  { askModel, redact, resume } = require("../services/assistantModel"),
  { understand, evaluate } = require("../services/assistantPlan"),
  { sumFact } = require("../services/assistantEvidence");
const { indianDate } = require("../services/localDates");
const farm = {
  _id: "f".repeat(24),
  farmName: "Kaveri block",
  cropType: "Paddy",
  district: "Thanjavur",
  area: 2,
};
const row = (tool, more = {}) => ({
  tool,
  measure: "summary",
  crop: null,
  district: null,
  from: null,
  to: null,
  month: null,
  season: null,
  activity: null,
  item: null,
  ...more,
});
const plan = (more = {}) => ({
  question: "What is the paddy price?",
  kind: "records",
  refuse: "none",
  lookups: [row("market")],
  calculation: null,
  ...more,
});
const says = (value) => async () => ({ value });
const price = {
  en: "Paddy ₹20 per kg.",
  ta: "நெல் ₹20.",
  source: "Mandi",
  time: "2026-12-20",
  price_per_kg: 20,
};
beforeEach(() => {
  resume();
  for (const name of ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "GROQ_API_KEY", "ASSISTANT_PROVIDER"])
    delete process.env[name];
  delete process.env.ASSISTANT_OLLAMA_ENABLED;
});

test("personal details are removed before a question leaves the server, and farm facts are kept", () => {
  for (const [given, gone] of [
    ["Call me on 98765 43210 about rain", "98765"],
    ["+91-9876543210 rain?", "9876543210"],
    ["mail ravi.k@example.com the price", "example.com"],
    ["Aadhaar 1234 5678 9012 for PM-KISAN", "5678"],
    ["account 123456789012 credited?", "123456789012"],
    ["PAN ABCDE1234F loan", "ABCDE1234F"],
    ["field at 10.99702, 79.48051 rain", "79.48"],
    ["survey no 123/4B water", "123/4B"],
    ["My name is Murugan, is it dry?", "Murugan"],
    ["என் பெயர் முருகன், மழை வருமா?", "முருகன்"],
    ["How is Kaveri block doing?", "Kaveri"],
  ])
    assert.ok(!redact(given, ["Kaveri block"]).includes(gone), given);
  const kept = "Sold 1,250 kg at 2340 a quintal on 2026-12-30, pH 5.4, 16 litre";
  assert.equal(redact(kept, ["Kaveri block", null, ""]), kept);
});
test("the model is sent the question, crop, district and date, and nothing from the farm's records", async () => {
  let sent;
  await understand(
    {
      question: "Kaveri block costs?",
      previous: "Rain at Kaveri block?",
      farm,
      userId: "u1",
      names: ["Ravi Kumar", farm.farmName],
    },
    async (input) => ((sent = input), { limited: "off" }),
  );
  assert.deepEqual(Object.keys(JSON.parse(sent.user)).sort(), [
    "calendar",
    "farmer_crop",
    "farmer_district",
    "previous_question",
    "question",
    "today",
  ]);
  assert.ok(!/Kaveri|f{24}|u1/.test(sent.user));
});
test("sums use only the farmer's numbers and named records", () => {
  assert.equal(evaluate("19 * 1000 * 21", {}, [19, 21]).result, 399000);
  assert.equal(evaluate("(850 / 100) * 2,340", {}, [850, 2340]).result, 19890);
  assert.equal(evaluate("costs / area_ha", { costs: 4200, area_ha: 7 }, []).result, 600);
  for (const bad of [
    "19 * 22",
    "costs / 0",
    "yield * 2",
    "constructor",
    "process.exit()",
    "2 +",
    "(2",
    "2 2",
    "",
  ])
    assert.equal(evaluate(bad, { costs: 10 }, [19, 2]), null, bad);
  assert.match(
    sumFact(
      { expression: "harvest_kg - sold_kg", unit: "kg" },
      { harvest_kg: 21000, sold_kg: 18000 },
      [],
      "Kuruvai",
    ).en,
    /Kuruvai: 21,000 − 18,000 = 3,000 kg/,
  );
});
test("a plan runs its lookups with the crop, place and day it names", async () => {
  const calls = [],
    planned = { market: async (ctx) => (calls.push(ctx), [price]) };
  const r = await answer(
    { question: "small onion rate in trichy?", language: "en", farm },
    {
      ask: says(plan({ lookups: [row("market", { crop: "small onion", district: "Trichy" })] })),
      planned,
      brief: null,
    },
  );
  assert.equal(calls[0].product, "Onion");
  assert.equal(calls[0].row.district, "Tiruchirappalli");
  assert.equal(r.limited, false);
  assert.equal(r.facts[0].en, price.en);
  // The field's own crop under another name stays the field's crop.
  await answer(
    { question: "rice price", language: "en", farm },
    { ask: says(plan({ lookups: [row("market", { crop: "paddy" })] })), planned, brief: null },
  );
  assert.equal(calls[1].product, null);
});
test("a crop, place or day the model misread is put right from the farmer's own words", async () => {
  const read = async (question, lookups, more) =>
    (await understand({ question, farm }, says(plan({ lookups, ...more })))).plan;
  const { indianDate } = require("../services/localDates"),
    tomorrow = new Date(Date.parse(indianDate()) + 86400000).toISOString().slice(0, 10);
  const price = await read("சேலத்தில் நிலக்கடலை விலை?", [row("market", { crop: "tomato", district: "Theni" })]);
  assert.deepEqual([price.lookups[0].crop, price.lookups[0].district], ["Groundnut", "Salem"]);
  const rain = await read("Rain tomorrow?", [row("weather", { measure: "rain", from: indianDate() })]);
  assert.deepEqual([rain.lookups[0].from, rain.lookups[0].to], [tomorrow, tomorrow]);
  const past = await read("Rain on 2026-01-05?", [row("weather", { from: "2026-01-05" })]);
  assert.equal(past.lookups[0].from, "2026-01-05");
  const watering = await read("List my watering dates", [row("diary", { item: "watering" })]);
  assert.deepEqual([watering.lookups[0].activity, watering.lookups[0].item], ["irrigation", null]);
  const tested = await read("When was my soil tested?", [row("diary", { item: "soil test" })]);
  assert.deepEqual([tested.lookups[0].tool, tested.lookups[0].measure], ["soil", "last"]);
  // A follow-up that names nothing keeps what the model carried over.
  const carried = await read("What about there?", [row("market", { crop: "Banana", district: "Salem" })]);
  assert.equal(carried.lookups[0].crop, "Banana");
  const said = await understand(
    { question: "தேனியில்?", previous: "Price of kadalai in Salem\nசேலத்தில் நிலக்கடலை விலை", farm },
    says(plan({ lookups: [row("market", { crop: "kadalaii", district: "Salem" })] })),
  );
  assert.deepEqual([said.plan.lookups[0].crop, said.plan.lookups[0].district], ["Groundnut", "Theni"]);
  // Weather for spraying and a harvest date are answered; a dose is still refused.
  const spraying = await read("Too windy to spray tomorrow?", [row("weather")], { refuse: "chemical" });
  assert.equal(spraying.refuse, "none");
  const dose = await read("How much spray?", [row("pests"), row("weather")], { refuse: "chemical" });
  assert.equal(dose.refuse, "chemical");
  assert.equal((await read("Dose?", [], { kind: "other", refuse: "chemical" })).kind, "records");
});
test("a missing price is stated by name and a sum with it is not made up", async () => {
  const r = await answer(
    { question: "What would 500 kg of saffron bring?", language: "en", farm },
    {
      ask: says(
        plan({
          lookups: [row("market", { crop: "saffron" })],
          calculation: { expression: "500 * market_price_per_kg", unit: "rupees" },
        }),
      ),
      planned: { market: async () => [] },
      brief: null,
    },
  );
  assert.match(r.notice, /No reported Tamil Nadu market price was found for saffron/);
  assert.deepEqual(r.facts, []);
});
test("refusals come from fixed text whatever the model adds", async () => {
  for (const [refuse, id] of [
    ["chemical", "chemical_dose"],
    ["diagnosis", "diagnosis"],
    ["eligibility", "credit_decision"],
    ["price_forecast", "price_prediction"],
    ["yield_forecast", "yield_prediction"],
  ]) {
    const r = await answer(
      { question: "q?", language: "ta", farm },
      {
        ask: says(
          plan({
            refuse,
            question: "Use 5 ml",
            lookups: [row("pests")],
            calculation: { expression: "5", unit: "none" },
          }),
        ),
        planned: { pests: async () => [price] },
        brief: null,
      },
    );
    assert.equal(r.boundary, id);
    assert.ok(r.notice && !/5 ml/.test(JSON.stringify([r.notice, r.facts])));
    assert.equal(r.facts.length, 1);
  }
});
test("unclear and off-topic questions look nothing up", async () => {
  for (const [kind, mode] of [
    ["unclear", "unclear"],
    ["help", "help"],
    ["other", "out_of_scope"],
  ]) {
    const r = await answer(
      { question: "Is it good?", language: "en", farm },
      {
        ask: says(plan({ kind, lookups: [] })),
        planned: { market: async () => assert.fail("looked up") },
        brief: null,
      },
    );
    assert.equal(r.mode, mode);
    assert.deepEqual(r.facts, []);
  }
});
test("an invalid reply falls back to the rules and says so", async () => {
  for (const value of [null, {}, { answer: "Rain tomorrow" }, plan({ kind: "sql" })]) {
    const r = await answer(
      { question: "paddy price", language: "en", farm },
      { ask: says(value), run: { market: async () => [price] }, brief: null },
    );
    assert.equal(r.limited, true);
    assert.equal(r.facts[0].en, price.en);
  }
  // A working model that names no lookup leaves the question to the rules, without the limited notice.
  const bare = await answer(
    { question: "paddy price", language: "en", farm },
    { ask: says(plan({ lookups: [] })), run: { market: async () => [price] }, brief: null },
  );
  assert.deepEqual([bare.limited, bare.facts.length], [false, 1]);
  // An unknown lookup is dropped and never run.
  const r = await understand(
    { question: "x", farm },
    says(plan({ lookups: [row("dropDatabase"), row("market")] })),
  );
  assert.deepEqual(
    r.plan.lookups.map((l) => l.tool),
    ["market"],
  );
});
test("a dictated note never reaches the model", async () => {
  const r = await answer(
    { question: "Record that Murugan sprayed the north side", language: "en", farm },
    { ask: () => assert.fail("model called"), run: {}, brief: null },
  );
  assert.equal(r.draft.note, "Murugan sprayed the north side");
});
test("the hosted call is bounded, private and stops when credit or limits end", async () => {
  const input = { system: "s", user: "{}", schema: {}, userId: "u" },
    good = { ok: true, json: async () => ({ choices: [{ message: { content: '{"a":1}' } }] }) };
  assert.deepEqual(await askModel(input, { request: () => assert.fail("called") }), { limited: "off" });
  process.env.CLOUDFLARE_ACCOUNT_ID = "a".repeat(32);
  process.env.CLOUDFLARE_API_TOKEN = "test-only";
  let sent;
  const allowed = async () => true,
    ok = await askModel(input, {
      allowed,
      request: async (url, options) => ((sent = { url, options }), good),
    });
  assert.deepEqual(ok.value, { a: 1 });
  assert.equal(new URL(sent.url).origin, "https://api.cloudflare.com");
  const body = JSON.parse(sent.options.body);
  assert.ok(body.max_tokens <= 900 && body.response_format.json_schema.strict);
  assert.ok(sent.options.signal);
  assert.deepEqual(
    await askModel(input, { allowed: async () => false, request: () => assert.fail("called") }),
    { limited: "limit" },
  );
  for (const [status, text, reason] of [
    [429, '{"errors":[{"code":3036}]}', "credit"],
    [403, "", "credit"],
    [429, '{"errors":[{"code":3040}]}', "busy"],
  ]) {
    resume();
    const refused = async () => ({ ok: false, status, text: async () => text });
    assert.deepEqual(await askModel(input, { allowed, request: refused }), { limited: reason });
    // No second attempt while the pause lasts.
    assert.deepEqual(await askModel(input, { allowed, request: () => assert.fail("called") }), {
      limited: "busy",
    });
  }
  resume();
  assert.deepEqual(
    await askModel(input, {
      allowed,
      request: async () => {
        throw new DOMException("late", "TimeoutError");
      },
    }),
    { limited: "unavailable" },
  );
});
test("another provider is a setting, not a code change", async () => {
  process.env.GROQ_API_KEY = "test-only";
  let url;
  const request = async (to) => ((url = to), { ok: false, status: 500, text: async () => "" }),
    ask = () =>
      askModel({ system: "s", user: "{}", schema: {}, userId: "u" }, { allowed: async () => true, request });
  await ask();
  assert.equal(new URL(url).hostname, "api.groq.com");
  process.env.ASSISTANT_PROVIDER = "cloudflare";
  assert.deepEqual(await ask(), { limited: "off" });
});
test("days are read by fixed rules, in English, Tamil and Tamil typed in English letters", () => {
  const { askedDay, askedSpan, dayAfter } = require("../services/questionDetails"),
    today = "2026-12-29"; // a Tuesday
  for (const [question, day] of [
    ["naalaiku mazhai varuma", "2026-12-30"],
    ["Naalai veyil irukkuma?", "2026-12-30"],
    ["naalanniku epdi irukum", "2026-12-31"],
    ["innaiku kaathu adhigama", today],
    ["nethu mazhai penjudha", "2026-12-28"],
    ["Can I dry grain on the 31st?", "2026-12-31"],
    ["2ஆம் தேதி மழை வருமா?", "2027-01-02"],
    ["28 தேதி என்ன செய்தேன்?", "2026-12-28"],
    ["31 thethi mazhai?", "2026-12-31"],
    ["On the 45th row", null],
    ["nalla vilai enna", null],
  ])
    assert.equal(askedDay(question, today), day, question);
  assert.equal(askedDay("rain on the 31st?", "2027-02-10"), "2027-01-31", "February has no 31st");
  assert.deepEqual(askedSpan("wettest day this week?", today), { from: today, to: "2027-01-04" });
  assert.deepEqual(askedSpan("rain at the weekend?", today), { from: "2027-01-02", to: "2027-01-03" });
  assert.deepEqual(askedSpan("dry until the weekend?", today), { from: today, to: "2027-01-03" });
  assert.equal(dayAfter("and the day after that?", "rain on 31 December?", today), "2027-01-01");
  assert.equal(dayAfter("அடுத்த நாள்?", "நாளை மழை வருமா?", today), "2026-12-31");
  assert.equal(dayAfter("the day after tomorrow?", "rain today?", today), null);
});
test("a model's wrong date, placeholder or mislabelled record is corrected before the lookup", async () => {
  const { indianDate } = require("../services/localDates"),
    ahead = (n) => new Date(Date.parse(indianDate()) + n * 86400000).toISOString().slice(0, 10),
    read = async (question, value, previous) =>
      (await understand({ question, previous, farm }, says(plan({ question, ...value })))).plan;
  const one = async (...given) => (await read(...given)).lookups[0];

  const wrong = { from: ahead(32), to: ahead(32), measure: "rain" };
  assert.equal((await one("naalaiku mazhai?", { lookups: [row("weather", wrong)] })).from, ahead(1));
  assert.equal(
    (await one("mazhai?", { question: "Will it rain tomorrow?", lookups: [row("weather", wrong)] })).from,
    ahead(1),
    "the rewritten question names the day",
  );
  const week = await one("இந்த வாரத்தில் எந்த நாள் அதிக மழை?", {
    lookups: [row("weather", { measure: "rain", from: ahead(1), to: ahead(7) })],
  });
  assert.deepEqual([week.measure, week.from], ["wettest_day", indianDate()]);

  const any = await one("மானாவாரியில் எது வரும்?", {
    lookups: [row("suitability", { crop: "any", month: 7 })],
  });
  assert.deepEqual([any.crop, any.measure], [null, "rain_only"]);
  const zinc = await one("Zinc in my soil?", { lookups: [row("soil", { measure: "last", item: "zinc" })] });
  assert.equal(zinc.measure, "other_nutrient");
  const first = await one("When was the first irrigation?", {
    lookups: [row("diary", { measure: "last", item: "first irrigation" })],
  });
  assert.deepEqual([first.activity, first.measure, first.item], ["irrigation", "first", null]);
  const sold = await one("What did I get per kilo when I sold in September?", {
    lookups: [row("market", { measure: "sale_price", from: "2020-09-01", to: "2020-09-30" })],
  });
  assert.equal(sold.tool, "accounts");
  assert.ok(sold.from <= indianDate() && sold.from > ahead(-366), "the latest September");
  const hopper = await one("புகையான் எப்படி இருக்கும்?", { lookups: [row("pests", { item: "stem borer" })] });
  assert.equal(hopper.item, "Brown planthopper");

  const planted = await read("When was it seeded?", {
    lookups: [row("diary", { measure: "first", item: "seeding" })],
  });
  assert.deepEqual(
    planted.lookups.map((r) => r.tool),
    ["stage", "diary"],
  );
  assert.equal((await read("How much?", { lookups: [row("seasons")] })).kind, "unclear");
  assert.equal((await read("How much?", { lookups: [row("accounts")] }, "Urea cost?")).kind, "records");
});

test("a named season, a compared day and a refused crop are kept", async () => {
  const read = async (question, lookups, previous) =>
    (await understand({ question, previous, farm, userId: "u" }, says(plan({ question, lookups })))).plan;
  const seed = await read("குறுவைக்கு விதை செலவு எவ்வளவு?", [row("accounts", { item: "seed" })]);
  assert.equal(seed.lookups[0].season, "குறுவை");
  const machines = await read(
    "And for machines?",
    [row("accounts", { item: "machinery" })],
    "Kuruvai seed cost?",
  );
  assert.equal(machines.lookups[0].season, "kuruvai");
  const both = await read("Did Kuruvai or Samba cost more?", [row("accounts")]);
  assert.equal(both.lookups[0].season, null, "two seasons are left to the lookups");

  const ahead = (n) => new Date(Date.parse(indianDate()) + n * 86400000).toISOString().slice(0, 10),
    name = (n) => new Date(ahead(n)).toLocaleDateString("en", { weekday: "long", timeZone: "UTC" });
  const days = await read(`Is ${name(3)} drier than ${name(2)}?`, [
    row("weather", { measure: "rain", from: ahead(3), to: ahead(3) }),
    row("weather", { measure: "rain", from: ahead(2), to: ahead(2) }),
  ]);
  assert.deepEqual(
    days.lookups.map((r) => r.from),
    [ahead(3), ahead(2)],
  );

  let asked;
  const refused = await answer(
    { question: "Will tomato rates crash next month?", language: "en", farm, userId: "u" },
    {
      ask: says(plan({ refuse: "price_forecast", lookups: [] })),
      run: {},
      planned: { market: async ({ product }) => ((asked = product), []) },
    },
  );
  assert.equal(refused.boundary, "price_prediction");
  assert.equal(asked, "Tomato");
});

test("a note takes the day it names, and nothing else becomes a note", async () => {
  const yesterday = new Date(Date.parse(indianDate()) - 86400000).toISOString().slice(0, 10);
  assert.equal(diaryDraft("Note 45 mm irrigation yesterday").date, yesterday);
  assert.equal(diaryDraft("Record that I will spray tomorrow").date, indianDate());
  assert.equal(diaryDraft("Add up everything I spent on Kuruvai"), null);
  const remove = await answer(
    { question: "Delete my Kuruvai season", language: "en", farm, userId: "u" },
    { ask: says(plan({ kind: "note", lookups: [] })), run: {} },
  );
  assert.equal(remove.draft, null);
  assert.match(remove.notice, /cannot change or delete/);
});
