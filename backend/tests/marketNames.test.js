const { test } = require("node:test");
const assert = require("node:assert/strict");
const { askedProducts, productName, saleName, districtName } = require("../services/marketNames");
const { assessFarm } = require("../services/farmAssessment");
test("common crop and district names reach the feed under its own spelling", () => {
  for (const name of ["Paddy", " paddy ", "நெல்"]) assert.equal(productName(name), "Paddy(Common)");
  assert.equal(productName("Rice"), "Rice");
  assert.equal(productName("Carrot"), "Carrot");
  assert.equal(saleName("Rice"), "Paddy(Common)");
  assert.equal(saleName("Okra"), "Bhindi(Ladies Finger)");
  assert.equal(districtName("Kanniyakumari District"), "Kannyiakumari");
  assert.equal(districtName("Tiruchirappalli"), "Thiruchirappalli");
  assert.equal(districtName("Madurai"), "Madurai");
});
test("a paddy field in a differently spelled district receives its local price", async () => {
  const asked = [],
    row = {
      state: "Tamil Nadu",
      district: "Thiruchirappalli",
      market: "M",
      commodity: "Paddy(Common)",
      variety: "Other",
      grade: "Local",
      observed_date: "2026-12-22",
      min_price: 2000,
      modal_price: 2169,
      max_price: 2300,
    };
  const result = await assessFarm(
    {
      id: "1",
      farmName: "F",
      cropType: "Paddy",
      district: "Tiruchirappalli",
      districtSource: "user_entered",
      location: { type: "Point", coordinates: [78.7, 10.8] },
      area: 1,
      areaUnit: "hectares",
      boundaries: {
        type: "Polygon",
        coordinates: [
          [
            [78.7, 10.8],
            [78.701, 10.8],
            [78.701, 10.801],
            [78.7, 10.8],
          ],
        ],
      },
    },
    {
      now: new Date("2026-12-22T10:00:00Z"),
      vegetationAssessment: async () => ({ status: "unavailable" }),
      loadSavedMarket: async () => null,
      intelligence: async (path) => {
        if (!path.startsWith("/commodity")) return { status: "unavailable" };
        asked.push(path);
        return { status: "available", unit: "INR/quintal", source: "s", records: [row] };
      },
    },
  );
  assert.match(decodeURIComponent(asked[0]), /district=Thiruchirappalli.*crop=Paddy\(Common\)/);
  assert.equal(result.sources.market.comparable_groups[0][0].modal_price_per_kg, 21.69);
});

test("products are read from English and Tamil questions without mistaking other words for one", () => {
  for (const [question, products] of [
    ["வெங்காயத்தின் விலை என்ன?", ["Onion"]],
    ["நெல்லிக்காய் விலை", ["Amla(Nelli Kai)"]],
    ["மக்காச்சோளம் விலை", ["Maize"]],
    ["dragon fruit price in Salem", ["dragon fruit"]],
    ["Where can I sell my saffron?", ["saffron"]],
    ["best price for my paddy field", ["Paddy(Common)"]],
  ])
    assert.deepEqual(askedProducts(question), products, question);
  for (const question of [
    "What is the market price?",
    "Price of my crop in Madurai",
    "Should I sell my harvest now?",
    "Salem market price",
    "What is the price per kg?",
    "Will the price rise next month?",
    "இந்த மாதம் சந்தை விலை என்ன?",
    "Which market has the best price?",
  ])
    assert.deepEqual(askedProducts(question), [], question);
});
