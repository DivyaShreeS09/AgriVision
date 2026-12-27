// Questions written before the rules were tuned for them: what must be looked up, for which crop, day and district.
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { answer } = require("../services/assistant"),
  { tools } = require("../services/assistantRecords"),
  { indianDate } = require("../services/localDates");
const farm = { _id: "f".repeat(24), farmName: "Test", cropType: "Paddy", district: "Thanjavur" };
const after = (n) => new Date(Date.parse(indianDate()) + n * 86400000).toISOString().slice(0, 10);
// [question, tool, { product, day, district, previous, boundary }]
const cases = [
  ["Is rain expected today?", "weather", { day: 0 }],
  ["How hot will it get tomorrow?", "weather", { day: 1 }],
  ["Do I need an umbrella for spraying day after tomorrow, will there be rain?", "weather", { day: 2 }],
  ["இன்று மழை பெய்யுமா?", "weather", { day: 0 }],
  ["நாளை வெப்பநிலை என்ன?", "weather", { day: 1 }],
  ["நாளை மறுநாள் மழை வருமா?", "weather", { day: 2 }],
  ["Show me the 7 day forecast", "weather", {}],
  ["Tomato rate in Salem", "market", { product: "Tomato", district: "Salem" }],
  ["What are they paying for paddy in Villupuram?", "market", { district: "Viluppuram" }],
  [
    "How much is brinjal selling for in Trichy market?",
    "market",
    { product: "Brinjal", district: "Tiruchirappalli" },
  ],
  ["சேலத்தில் தக்காளி விலை என்ன?", "market", { product: "Tomato", district: "Salem" }],
  ["ஈரோட்டில் மஞ்சள் விலை", "market", { product: "Turmeric", district: "Erode" }],
  ["தஞ்சாவூர் நெல் விலை", "market", { district: "Thanjavur" }],
  ["மதுரை சந்தையில் வெங்காயம் என்ன விலை?", "market", { product: "Onion", district: "Madurai" }],
  ["Where can I sell my crop?", "market", {}],
  ["and tomato?", "market", { previous: "What is the paddy price?", product: "Tomato" }],
  ["what about in Madurai?", "market", { previous: "onion price", product: "Onion", district: "Madurai" }],
  ["What about tomorrow?", "weather", { previous: "Will it rain today?", day: 1 }],
  ["நாளை எப்படி?", "weather", { previous: "இன்று மழை பெய்யுமா?", day: 1 }],
  ["தக்காளி?", "market", { previous: "நெல் விலை என்ன?", product: "Tomato" }],
  ["How much have I spent on labour?", "accounts", { previous: "tomato price" }],
  ["When did I last irrigate?", "diary", {}],
  ["Did I spray anything this month?", "diary", {}],
  ["கடைசியாக எப்போது உரம் போட்டேன்?", "diary", {}],
  ["What stage is my crop at?", "stage", {}],
  ["How old is my crop now?", "stage", {}],
  ["என் பயிர் எந்த வளர்ச்சி நிலையில் உள்ளது?", "stage", {}],
  ["நட்டு எத்தனை நாள் ஆகிறது?", "stage", {}],
  ["Should I irrigate today?", "water", {}],
  ["இன்று தண்ணீர் பாய்ச்ச வேண்டுமா?", "water", {}],
  ["Can I grow groundnut in January?", "suitability", { product: "Groundnut" }],
  ["Is it a good time to sow maize?", "suitability", { product: "Maize" }],
  ["தக்காளி பயிரிடலாமா?", "suitability", { product: "Tomato" }],
  ["What is the pH of my land's soil?", "soil", {}],
  ["Is the soil map more reliable than my lab soil test?", "soil", {}],
  ["Has the greenness of my field dropped?", "satellite", {}],
  ["Did I make a profit this season?", "accounts", {}],
  ["லாபம் கிடைத்ததா?", "accounts", {}],
  ["Which scheme helps with a solar pump?", "schemes", {}],
  ["Is there a cyclone warning for my district?", "alerts", {}],
  ["What should I do in the field tomorrow?", "checks", {}],
  ["How do I keep groundnut after harvest without fungus? storage tips", "storage", { product: "Groundnut" }],
  ["What will the tomato price be next week?", "market", { product: "Tomato", boundary: "price_prediction" }],
  [
    "what about tomorrow?",
    "market",
    { previous: "tomato price", product: "Tomato", boundary: "price_prediction" },
  ],
  ["How many ml of fungicide per litre?", "pests", { boundary: "chemical_dose" }],
  ["Who is the prime minister?", null, {}],
  ["Tell me a joke", null, { previous: "tomato price" }],
];
cases.push(
  // Second set, written after the first was passing.
  ["Any chance of showers on Friday?", "weather", {}],
  ["Will there be rain in Salem tomorrow?", "weather", { day: 1, district: "Salem" }],
  ["வெள்ளிக்கிழமை மழை வருமா?", "weather", {}],
  ["Who is buying coconut in Coimbatore?", "market", { product: "Coconut", district: "Coimbatore" }],
  ["கோயம்புத்தூரில் தேங்காய் விலை எவ்வளவு?", "market", { product: "Coconut", district: "Coimbatore" }],
  ["What was the onion price yesterday?", "market", { product: "Onion", day: -1 }],
  ["May I sow tomato now?", "suitability", { product: "Tomato" }],
  ["நிலக்கடலை விதைக்கலாமா?", "suitability", { product: "Groundnut" }],
  ["எவ்வளவு உரம் போட்டேன் என்று நாட்குறிப்பில் உள்ளதா?", "diary", {}],
  ["when was my paddy planted and what stage is it", "stage", {}],
  ["Is my soil acidic?", "soil", {}],
  ["What did machinery cost me?", "accounts", {}],
  ["Do I qualify for a crop loan?", "schemes", { boundary: "credit_decision" }],
  ["What's wrong with my crop, leaves have brown spots?", "cases", { boundary: "diagnosis" }],
  [
    "and brinjal in Madurai?",
    "market",
    { previous: "tomato price\nand onion?", product: "Brinjal", district: "Madurai" },
  ],
  ["Namakkal", "market", { previous: "what is the maize rate", product: "Maize", district: "Namakkal" }],
  ["Thanks", null, { previous: "tomato price" }],
  ["Compare this season with last year", "seasons", {}],
  ["எனக்கு என்ன பணிகள் உள்ளன?", "tasks", {}],
  ["Which insects attack paddy?", "pests", {}],
  // Third set, run once against the finished rules.
  ["Will Sunday be rainy?", "weather", {}],
  ["Is it going to be windy tonight?", "weather", { day: 0 }],
  ["திருச்சியில் கத்தரிக்காய் விலை என்ன?", "market", { product: "Brinjal", district: "Tiruchirappalli" }],
  ["Best price for my paddy near Tiruvarur", "market", { district: "Tiruvarur" }],
  ["How many days since planting?", "stage", {}],
  ["எப்போது நீர் பாய்ச்சினேன்?", "diary", {}],
  ["Which crop suits my land in June?", "suitability", {}],
  ["Should I water the field tomorrow or wait for rain?", "water", {}],
  ["அரசு காப்பீடு திட்டம் பற்றி சொல்லுங்கள்", "schemes", {}],
  ["what about next monday", "weather", { previous: "will it rain today" }],
  [
    "and for turmeric?",
    "market",
    { previous: "What was the tomato price in Erode?", product: "Turmeric", district: "Erode" },
  ],
  ["What did I harvest last year?", "seasons", {}],
  ["Show my total income", "accounts", {}],
  ["வெண்டைக்காய் எப்படி சேமிப்பது?", "storage", { product: "Bhindi(Ladies Finger)" }],
  ["Write me a poem about rivers", null, {}],
);
test("unseen questions reach the right record, crop, day and district", async () => {
  const wrong = [];
  for (const [question, tool, want] of cases) {
    const calls = [],
      run = Object.fromEntries(
        Object.keys(tools).map((name) => [
          name,
          async (input) => (calls.push({ name, ...input }), [{ en: name, ta: name, source: "s" }]),
        ]),
      );
    const reply = await answer(
      { question, previous: want.previous, language: "en", farm },
      { ask: async () => null, run, brief: null },
    );
    const call = calls.find((c) => c.name === tool);
    const got = {
      tool: tool === null ? (calls.length ? calls.map((c) => c.name).join() : null) : (call?.name ?? null),
      product: call?.product ?? null,
      day: want.day === undefined ? null : (call?.day ?? null),
      district: call?.district ?? null,
      boundary: reply.boundary ?? null,
    };
    const expected = {
      tool,
      product: want.product ?? null,
      day: want.day === undefined ? null : after(want.day),
      district: want.district ?? null,
      boundary: want.boundary ?? null,
    };
    try {
      assert.deepEqual(got, expected);
    } catch {
      wrong.push({ question, got, expected });
    }
  }
  assert.deepEqual(wrong, [], `${cases.length - wrong.length} of ${cases.length} correct`);
});
test("a field's own district is searched before other districts are quoted", async (t) => {
  const Price = require("../models/CommodityPrice"),
    saved = [],
    row = (district, market, observed_date) => ({
      state: "Tamil Nadu",
      commodity: "Paddy(Common)",
      variety: "Other",
      district,
      market,
      observed_date,
      modal_price: 1600,
    });
  // The feed's newest day has nothing from Chengalpattu; its own older report needs its own request.
  const own = row("Chengalpet", "Madurantagam RM", after(-12)),
    other = row("Ranipet", "Ammoor RM", after(-1));
  t.mock.method(require("../services/intelligenceService"), "intelligence", async (path) => ({
    status: "available",
    records: [path.includes("district=Chengalpet") ? own : other],
  }));
  t.mock.method(require("../services/commodityStorage"), "storeCommodityPage", async (page) =>
    saved.push(...page.records),
  );
  t.mock.method(Price, "find", (where) => {
    const rows = saved
      .filter((r) => !where.district || where.district.$in.includes(r.district))
      .sort((a, b) => b.observed_date.localeCompare(a.observed_date));
    return { sort: () => ({ limit: (n) => ({ lean: async () => rows.slice(0, n) }) }) };
  });
  const ask = (district) =>
    answer(
      { question: "நெல் விலை", language: "ta", farm: { ...farm, district } },
      { ask: async () => null, brief: async () => ({ items: [] }) },
    );
  const reply = await ask("Chengalpattu");
  assert.equal(reply.facts.length, 1);
  assert.match(reply.facts[0].en, /Madurantagam RM, Chengalpattu.*₹16 per kg.*12 days old/);
  assert.match(reply.facts[0].ta, /செங்கல்பட்டு/);
  assert.match((await ask("Erode")).facts[0].en, /No Paddy\(Common\) price is reported for Erode/);
});
