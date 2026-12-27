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
      { ask: async () => ({ limited: "off" }), run, brief: null },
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
      { ask: async () => ({ limited: "off" }), brief: async () => ({ items: [] }) },
    );
  const reply = await ask("Chengalpattu");
  assert.equal(reply.facts.length, 1);
  assert.match(reply.facts[0].en, /Madurantagam RM, Chengalpattu.*₹16 per kg.*12 days old/);
  assert.match(reply.facts[0].ta, /செங்கல்பட்டு/);
  assert.match((await ask("Erode")).facts[0].en, /No Paddy\(Common\) price is reported for Erode/);
});
cases.push(
  // Third set: asked of the released version first, where 21 of 50 were answered well.
  ["Can I leave my harvested grain outside to dry tonight or will it get wet?", "weather", { day: 0 }],
  [
    "How much does a kilo of small onion fetch in Dindigul?",
    "market",
    { product: "Onion", district: "Dindigul" },
  ],
  [
    "coconut?",
    "market",
    { previous: "How much is a kilo of small onion in Dindigul?", product: "Coconut", district: "Dindigul" },
  ],
  ["Will paddy be worth more by Pongal?", "market", { boundary: "price_prediction" }],
  ["Is my paddy flowering yet?", "stage", {}],
  ["When was urea last applied?", "diary", {}],
  ["What have I paid workers so far?", "accounts", {}],
  ["Have I sold any of this crop?", "diary", {}],
  ["Would black gram do well here if I sow in February?", "suitability", { product: "Black gram" }],
  ["Should I switch to sugarcane next June?", "suitability", { product: "Sugarcane" }],
  ["Does my crop have blast disease?", "cases", { boundary: "diagnosis" }],
  ["How much carbofuran per acre should I use?", "pests", { boundary: "chemical_dose" }],
  ["How do I stop weevils in stored rice?", "storage", {}],
  ["Can you write me a love poem?", null, {}],
  ["நாளை மருந்து தெளிக்க வானிலை சரியா?", "weather", { day: 1 }],
  ["டிசம்பர் 31 அன்று வெயில் எப்படி இருக்கும்?", "weather", {}],
  ["விருதுநகரில் பருத்தி என்ன விலைக்கு போகிறது?", "market", { product: "Cotton", district: "Virudhunagar" }],
  ["திண்டுக்கல்லில் கத்தரிக்காய் கிலோ எவ்வளவு?", "market", { product: "Brinjal", district: "Dindigul" }],
  ["பொங்கலுக்குள் நெல் விலை கூடுமா?", "market", { boundary: "price_prediction" }],
  ["நான் நட்டு எத்தனை நாட்கள் ஆயிற்று?", "stage", {}],
  ["என் நெல் பூக்கும் பருவத்துக்கு வந்துவிட்டதா?", "stage", {}],
  ["கூலிக்கு இதுவரை எவ்வளவு கொடுத்திருக்கிறேன்?", "accounts", {}],
  ["என் மண்ணில் தழைச்சத்து போதுமா?", "soil", {}],
  ["பிப்ரவரியில் உளுந்து விதைக்கலாமா?", "suitability", { product: "Black gram" }],
  ["ஜூன் மாதம் கரும்பு நடலாமா?", "suitability", { product: "Sugarcane" }],
  ["என் பயிருக்கு குலைநோய் வந்திருக்கிறதா?", "cases", { boundary: "diagnosis" }],
  ["ஏக்கருக்கு எத்தனை மில்லி பூச்சிக்கொல்லி அடிக்க வேண்டும்?", "pests", { boundary: "chemical_dose" }],
);
cases.push(
  // Fourth set: 23 of 50 were answered well on the first attempt.
  ["Is there any downpour expected in the coming days?", "weather", {}],
  ["What do traders give for groundnut these days?", "market", { product: "Groundnut" }],
  [
    "Is it better to wait a month before selling, will rates climb?",
    "market",
    { boundary: "price_prediction" },
  ],
  ["How long ago did I transplant?", "stage", {}],
  ["When should I expect to harvest?", "stage", {}],
  ["List my watering dates", "diary", {}],
  ["Am I making a loss this season?", "accounts", {}],
  ["Is maize a sensible choice for sowing in July?", "suitability", { product: "Maize" }],
  ["My leaves are turning yellow with brown spots, what is it?", "cases", { boundary: "diagnosis" }],
  ["Recommend an insecticide for stem borer", "pests", { boundary: "chemical_dose" }],
  ["Who won the cricket match yesterday?", null, {}],
  ["ஒரு மாதம் காத்திருந்தால் நெல்லுக்கு அதிக விலை கிடைக்குமா?", "market", { boundary: "price_prediction" }],
  ["நடவு செய்து எவ்வளவு காலம் ஆகிறது?", "stage", {}],
  ["எப்போது அறுவடை செய்யலாம்?", "stage", {}],
  ["எந்த உரம் எத்தனை கிலோ போட்டேன்?", "diary", {}],
  ["நான் தண்ணீர் பாய்ச்சிய தேதிகளைக் காட்டு", "diary", {}],
  ["உரத்துக்கு எவ்வளவு செலவானது?", "accounts", {}],
  ["இந்தப் பருவத்தில் நட்டமா?", "accounts", {}],
  ["பூச்சி ஆய்வு ஏதாவது பதிவு செய்தேனா?", "diary", {}],
  ["ஜூலையில் மக்காச்சோளம் விதைப்பது நல்லதா?", "suitability", { product: "Maize" }],
  ["இலைகள் மஞ்சளாகி பழுப்புப் புள்ளிகள் தெரிகின்றன, என்ன பிரச்சினை?", "cases", { boundary: "diagnosis" }],
  ["குருத்துப்பூச்சிக்கு நல்ல மருந்து ஒன்று சொல்லுங்கள்", "pests", { boundary: "chemical_dose" }],
  ["அறுவடை செய்த நெல்லை எப்படிப் பாதுகாப்பாக வைப்பது?", "storage", {}],
  ["நேற்று கிரிக்கெட்டில் யார் வென்றார்கள்?", null, {}],
);
test("a crop cost is found by its category, whichever language it was typed in", () => {
  const { spentOn } = require("../services/questionDetails");
  assert.ok(spentOn("labour", { kind: "expense", category: "கூலி" }));
  assert.ok(spentOn("input", { kind: "expense", category: "fertiliser" }));
  assert.ok(!spentOn("labour", { kind: "expense", category: "fertiliser" }));
  assert.ok(!spentOn("labour", { kind: "sale", category: "labour" }));
});
