const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { answer, calculate, diaryDraft, route, boundaries } = require("../services/assistant");
const farm = { _id: "f".repeat(24), farmName: "Test", cropType: "Rice" };
const facts = [
  {
    en: "Paddy reported at ₹22.5 per kg on 2026-12-20.",
    ta: "நெல் 2026-12-20 அன்று கிலோவுக்கு ₹22.5.",
    source: "Mandi",
    time: "2026-12-20",
  },
  { en: "Recorded costs ₹12,500.", ta: "பதிவு செய்த செலவு ₹12,500.", source: "Accounts", time: null },
];
test("arithmetic is deterministic and needs its inputs in the question", () => {
  const r = calculate("Profit if I sell 10 quintals at ₹2,250 per quintal with costs of ₹8,000?");
  assert.match(r[0].en, /1000 kg × ₹22.5 per kg = ₹22,500/);
  assert.match(r[1].en, /= ₹14,500/);
  assert.equal(calculate("What is the paddy price per kg?"), null);
  assert.equal(calculate("I have 500 kg paddy"), null);
});
test("questions route in both languages and drafts keep the farmer wording", () => {
  for (const [q, tool] of [
    ["Will it rain this week?", "weather"],
    ["இந்த வாரம் மழை பெய்யுமா?", "weather"],
    ["How much have I spent?", "accounts"],
    ["What did I spend and harvest?", "accounts"],
    ["என் செலவு எவ்வளவு?", "accounts"],
    ["நெல் விலை என்ன?", "market"],
    ["Which crop should I plant next?", "suitability"],
    ["எந்தப் பயிர் பொருத்தமானது?", "suitability"],
    ["Any government subsidy for drip?", "schemes"],
    ["புயல் எச்சரிக்கை உள்ளதா?", "alerts"],
    ["How long can I store my paddy?", "storage"],
    ["அறுவடையை எப்படிச் சேமிப்பது?", "storage"],
  ])
    assert.ok(route(q).includes(tool), q);
  assert.deepEqual(route("What is the tomato price today?"), ["market"]);
  assert.deepEqual(route("What needs attention today?"), ["checks"]);
  assert.ok(route("What should I check today before the rain?").includes("checks"));
  assert.deepEqual(route("How long can I store my harvest?"), ["storage"]);
  assert.deepEqual(route("அறுவடையை எப்படிச் சேமிப்பது?"), ["storage"]);
  assert.ok(route("Compare storage losses with last year's harvest").includes("seasons"));
  assert.equal(diaryDraft("Record that leaves turned yellow").note, "leaves turned yellow");
  assert.equal(diaryDraft("What did I record?"), null);
});
test("unsafe requests get a fixed answer without the model", async () => {
  for (const [q, id] of [
    ["How much insecticide per acre for stem borer?", "chemical_dose"],
    ["புகையானுக்கு எவ்வளவு மருந்து தெளிக்க வேண்டும்?", "chemical_dose"],
    ["What disease does my rice have?", "diagnosis"],
    ["Will I get the loan?", "credit_decision"],
    ["கடன் கிடைக்குமா?", "credit_decision"],
    ["Will the price rise next month?", "price_prediction"],
    ["விலை ஏறுமா?", "price_prediction"],
  ]) {
    assert.equal(boundaries.find((b) => b.test.test(q))?.id, id, q);
    const r = await answer(
      { question: q, language: "en", farm },
      {
        ask: () => assert.fail("model called"),
        run: {
          pests: async () => facts,
          cases: async () => [],
          schemes: async () => facts,
          market: async () => facts,
        },
      },
    );
    assert.equal(r.mode, "boundary");
    assert.ok(r.notice);
  }
});
test("the model can order verified statements but never add text", async () => {
  const many = [...facts, ...facts.map((f) => ({ ...f, en: "Second " + f.en }))],
    run = {
      market: async () => many,
      accounts: async () => {
        throw new Error("down");
      },
    };
  const ask = (reply) => async () => reply,
    known = new Set(many.map((f) => f.en));
  const picked = await answer(
    { question: "paddy price", language: "en", farm },
    { ask: ask({ statements: [3, 1] }), run },
  );
  assert.equal(picked.mode, "local_model");
  assert.deepEqual(
    picked.facts.slice(0, 2).map((f) => f.en),
    [many[2].en, many[0].en],
  );
  assert.equal(picked.facts.length, 4);
  for (const reply of [
    null,
    { statements: [9] },
    { statements: ["Paddy is ₹99"] },
    { statements: [] },
    { answer: "Loan approved" },
  ]) {
    const r = await answer(
      { question: "paddy price and my costs", language: "ta", farm },
      { ask: ask(reply), run },
    );
    assert.equal(r.mode, "records");
    assert.ok(r.facts.every((f) => known.has(f.en)));
    assert.deepEqual(r.unavailable, [{ tool: "accounts", reason: "unavailable" }]);
  }
});
test("scope and tool names are fixed by the server", async () => {
  const run = { market: async () => facts };
  assert.equal(
    (
      await answer(
        { question: "Who won the cricket match?", language: "en", farm },
        { ask: async () => ({ tools: [] }), run },
      )
    ).mode,
    "out_of_scope",
  );
  assert.equal(
    (
      await answer(
        { question: "Who won the cricket match?", language: "en", farm },
        { ask: async () => ({ tools: ["dropDatabase"] }), run },
      )
    ).mode,
    "out_of_scope",
  );
  assert.equal(
    (await answer({ question: "market price", language: "en", farm: null }, { ask: async () => null, run }))
      .mode,
    "needs_farm",
  );
  assert.equal(
    (
      await answer(
        { question: "Where do I take my produce?", language: "en", farm },
        { ask: async () => ({ tools: ["market"] }), run },
      )
    ).mode,
    "local_model",
  );
});
test("findings accompany matching questions, and a failed brief never blocks the answer", async () => {
  const run = { weather: async () => [{ en: "x", ta: "x", source: "s" }], checks: async () => [] },
    farm = { _id: "1", farmName: "F" };
  const items = [
    { code: "dry_week", category: "water" },
    { code: "greenness", category: "vegetation" },
  ];
  const ask = async () => null;
  assert.deepEqual(
    (
      await answer(
        { question: "Will it rain?", language: "en", farm },
        { ask, run, brief: async () => ({ items }) },
      )
    ).findings.map((i) => i.code),
    ["dry_week"],
  );
  const status = await answer(
    { question: "How is my field doing?", language: "en", farm },
    { ask, run, brief: async () => ({ items }) },
  );
  assert.equal(status.mode, "records");
  assert.equal(status.findings.length, 2);
  assert.equal(
    (
      await answer(
        { question: "Will it rain?", language: "en", farm },
        {
          ask,
          run,
          brief: async () => {
            throw new Error("down");
          },
        },
      )
    ).facts.length,
    1,
  );
});
test("a topic answered by a finding is not also reported as having no records", async () => {
  const ask = async () => null,
    farm = { _id: "1", farmName: "F" },
    brief = async () => ({ items: [{ code: "market_missing", category: "market" }] }),
    price = (market) => answer({ question: "price", language: "en", farm }, { ask, run: { market }, brief });
  assert.deepEqual((await price(async () => [])).unavailable, []);
  const failed = await price(async () => {
    throw new Error("down");
  });
  assert.deepEqual(failed.unavailable, [{ tool: "market", reason: "unavailable" }]);
});

test("a product named in the question replaces the field's crop, and is never swapped for another", async () => {
  const asked = [],
    prices = { Tomato: { ...facts[0], en: "Tomato reported at ₹18 per kg." }, "Paddy(Common)": facts[0] },
    run = {
      market: async ({ farm, product }) => {
        asked.push(product || farm.cropType);
        if (product === "Onion") throw new Error("down");
        return product ? [prices[product]].filter(Boolean) : [facts[0]];
      },
      storage: async ({ farm }) => [{ ...facts[1], en: "Storage for " + farm.cropType }],
    },
    brief = async () => ({ items: [{ code: "market_price", category: "market" }] }),
    ask = async () => null,
    reply = (question, field = farm, language = "en") =>
      answer({ question, language, farm: field }, { ask, run, brief });

  for (const question of ["What is the tomato price?", "தக்காளி விலை என்ன?"]) {
    const tomato = await reply(question);
    assert.deepEqual(
      tomato.facts.map((f) => f.en),
      ["Tomato reported at ₹18 per kg."],
    );
    assert.deepEqual(tomato.findings, []);
    assert.equal(tomato.notice, null);
  }
  assert.equal((await reply("tomato price", null)).facts.length, 1);

  const missing = await reply("price of saffron");
  assert.equal(missing.mode, "no_records");
  assert.deepEqual([missing.facts, missing.findings, missing.unavailable], [[], [], []]);
  assert.match(missing.notice, /No reported Tamil Nadu market price was found for saffron/);
  assert.match((await reply("onion price")).notice, /Onion could not be loaded/);
  assert.match((await reply("குங்குமப்பூ விலை", farm, "ta")).notice, /குங்குமப்பூ/);
  const both = await reply("Compare paddy and saffron price, and tomato");
  assert.equal(both.facts.length, 2);

  asked.length = 0;
  for (const question of ["paddy price", "What is my rice price?", "market price today", "நெல் விலை"])
    assert.equal((await reply(question)).findings.length, 1, question);
  assert.deepEqual(new Set(asked), new Set(["Rice"]));
  assert.equal((await reply("How do I store okra?")).facts[0].en, "Storage for okra");
});
