// The price feed matches names exactly and spells many of them its own way. Each entry is the same
// product or the same district under another common name, checked against the feed on 2026-12-22.
// Paddy is unmilled grain, so "rice" is deliberately not mapped to it.
const products = {
  "Paddy(Common)": ["paddy", "paddy (common)", "nel", "நெல்"],
  "Ragi(Finger Millet)": ["ragi", "finger millet", "kezhvaragu", "கேழ்வரகு"],
  "Bhindi(Ladies Finger)": [
    "okra",
    "bhindi",
    "bhendi",
    "ladies finger",
    "lady's finger",
    "vendakkai",
    "வெண்டைக்காய்",
    "வெண்டை",
  ],
  "Green Chilli": ["chilli", "chili", "chillies", "green chillies", "green chili", "பச்சை மிளகாய்", "மிளகாய்"],
  "Red gram/Arhar/Tur(whole)": ["red gram", "redgram", "toor", "tur", "arhar", "pigeon pea", "துவரை"],
  Groundnut: ["peanut", "groundnuts", "நிலக்கடலை"],
  Maize: ["corn", "மக்காச்சோளம்"],
  Brinjal: ["eggplant", "aubergine", "கத்தரிக்காய்", "கத்தரி"],
  Tomato: ["tomatoes", "தக்காளி"],
  Onion: ["onions", "வெங்காயம்"],
  Banana: ["bananas", "plantain", "வாழை", "வாழைப்பழம்"],
  Coconut: ["coconuts", "தேங்காய்", "தென்னை"],
  Mango: ["mangoes", "மாம்பழம்", "மா"],
  "Water Melon": ["watermelon", "தர்பூசணி"],
  Drumstick: ["moringa", "முருங்கைக்காய்", "முருங்கை"],
  Tapioca: ["cassava", "மரவள்ளி", "மரவள்ளிக்கிழங்கு"],
  "Cucumbar(Kheera)": ["cucumber", "வெள்ளரிக்காய்", "வெள்ளரி"],
  Raddish: ["radish", "முள்ளங்கி"],
  "Ridgeguard(Tori)": ["ridge gourd", "ridgegourd", "பீர்க்கங்காய்"],
  Snakeguard: ["snake gourd", "snakegourd", "புடலங்காய்"],
  "Chikoos(Sapota)": ["sapota", "chikoo", "சப்போட்டா"],
  "Cluster beans": ["cluster bean", "கொத்தவரங்காய்"],
  Soyabean: ["soybean", "soya bean", "சோயாபீன்"],
  "Ginger(Green)": ["ginger", "இஞ்சி"],
  Jasmine: ["malli", "மல்லிகை"],
};
// Feed spelling: official spelling first, then other common ones.
const districts = {
  Chengalpet: ["Chengalpattu"],
  Kancheepuram: ["Kancheepuram", "Kanchipuram"],
  Kannyiakumari: ["Kanniyakumari", "Kanyakumari"],
  "The Nilgiris": ["Nilgiris", "Nilgiri"],
  Thenkasi: ["Tenkasi"],
  Thiruchirappalli: ["Tiruchirappalli", "Trichy", "Tiruchi"],
  Thirupathur: ["Tirupathur", "Tirupattur"],
  Thiruppur: ["Tiruppur", "Tirupur"],
  Thiruvallur: ["Tiruvallur"],
  Thiruvannamalai: ["Tiruvannamalai"],
  Villupuram: ["Viluppuram"],
  Thoothukudi: ["Thoothukudi", "Tuticorin"],
  Sivagangai: ["Sivaganga"],
  Tiruvarur: ["Tiruvarur", "Thiruvarur"],
  Ranipet: ["Ranipet", "Ranipettai"],
  Kallakurichi: ["Kallakurichi", "Kallakkurichi"],
};
const key = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/ district$/, "");
const index = (table) =>
  new Map(
    Object.entries(table).flatMap(([name, others]) =>
      [key(name), ...others.map(key)].map((other) => [other, name]),
    ),
  );
const productIndex = index(products),
  districtIndex = index(districts);
/** A field registered as rice sells unmilled paddy. A price search for rice still means milled rice. */
const saleName = (crop) =>
  /^(rice|அரிசி)$/i.test(String(crop ?? "").trim()) ? "Paddy(Common)" : productName(crop);
/** Names the feed does not spell differently pass through unchanged. */
const productName = (value) => productIndex.get(key(value)) ?? String(value ?? "").trim();
const districtName = (value) => districtIndex.get(key(value)) ?? String(value ?? "").trim();
/** The spelling people know, for display and for matching a farm's own district. */
const officialDistrict = (value) => districts[districtName(value)]?.[0] ?? String(value ?? "").trim();
module.exports = { saleName, productName, districtName, officialDistrict };
