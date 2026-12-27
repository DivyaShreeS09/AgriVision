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
  "Bajra(Pearl Millet/Cumbu)": ["bajra", "pearl millet", "cumbu", "கம்பு"],
  "Jowar(Sorghum)": ["jowar", "sorghum", "cholam", "சோளம்"],
  "Amla(Nelli Kai)": ["amla", "gooseberry", "நெல்லிக்காய்"],
  "Jack Fruit(Ripe)": ["jackfruit", "jack fruit", "பலாப்பழம்", "பலா"],
  "Coriander(Leaves)": ["coriander", "கொத்தமல்லி"],
  Potato: ["potatoes", "உருளைக்கிழங்கு"],
  Turmeric: ["மஞ்சள்"],
  Carrot: ["carrots", "கேரட்"],
  Cabbage: ["cabbages", "முட்டைக்கோஸ்"],
  Garlic: ["பூண்டு"],
  Lemon: ["lemons", "எலுமிச்சை"],
  Papaya: ["papayas", "பப்பாளி"],
  // Asked about by name, though this feed seldom or never reports them.
  Rice: ["அரிசி"],
  Cotton: ["பருத்தி"],
  "Black gram": ["blackgram", "urad", "ulundu", "உளுந்து"],
  "Green gram": ["greengram", "moong", "பாசிப்பயறு", "பச்சைப்பயறு"],
  Sesame: ["gingelly", "til", "ellu", "எள்"],
  Sunflower: ["சூரியகாந்தி"],
  Sugarcane: ["sugar cane", "karumbu", "கரும்பு"],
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
const askable = Object.entries(products)
  .flatMap(([name, others]) => [name, ...others].map((word) => ({ name, word: key(word) })))
  .sort((a, b) => b.word.length - a.word.length);
const notProducts = new Set(
  (
    "a an any all the this that these those my our your his her their its it i me we you is are was be do does can " +
    "should will what whats which where when how much of for in at to on and or per kg quintal today todays now " +
    "tomorrow latest current recent new daily weekly average local nearby nearest market markets mandi reported " +
    "good better best high higher highest low lower lowest fair minimum maximum support base selling sale sell " +
    "buying retail wholesale crop crops harvest produce field farm " +
    "something anything everything goods price prices rate soon here there directly online buyer buyers trader " +
    "என் எனது எங்கள் இந்த அந்த இன்றைய இன்று நாளை தற்போதைய சமீபத்திய சந்தை சந்தையில் பயிர் பயிரின் பயிருக்கு " +
    "விளைபொருள் நல்ல சிறந்த அதிக குறைந்த விற்பனை என்ன எவ்வளவு அதன் இதன் மொத்த சில்லறை வயல் வயலின் அறுவடை"
  ).split(" "),
);
const districtWords = new Set([
  ...districtIndex.keys(),
  ..."ariyalur chennai coimbatore cuddalore dharmapuri dindigul erode karur krishnagiri madurai mayiladuthurai nagapattinam namakkal perambalur pudukkottai ramanathapuram salem thanjavur theni tirunelveli vellore virudhunagar tamil nadu".split(
    " ",
  ),
]);
/** Products a question names, under the feed's spelling. Unknown names are returned as written. */
function askedProducts(question) {
  let rest = ` ${key(question).replace(/[^\p{L}\p{M}\p{N}()/']+/gu, " ")} `;
  const found = new Set();
  for (const { name, word } of askable) {
    const tamil = /\p{Script=Tamil}/u.test(word),
      stem = word.replace(/(ம்|ு)$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      // Tamil adds case endings to the word; very short names must match whole.
      pattern = tamil && word.length > 2 ? ` ${stem}[\\p{L}\\p{M}]*(?= )` : ` ${stem}(?= )`,
      next = rest.replace(new RegExp(pattern, "gu"), " ");
    if (next !== rest) found.add(name);
    rest = next;
  }
  if (found.size) return [...found].slice(0, 3);
  const words = rest.trim().split(" "),
    known = (word) => !word || notProducts.has(word) || districtWords.has(word) || /\d/.test(word),
    at = words.findIndex((word) => /^(prices?|rates?|விலை.*)$/.test(word));
  // "price of dragon fruit" or "selling dragon fruit", then "dragon fruit price".
  const start = words.findIndex(
    (word, i) => (/^(of|for)$/.test(word) && at >= 0 && i > at) || /^sell(ing)?$/.test(word),
  );
  const take = (list) => list.slice(0, list.findIndex(known) < 0 ? undefined : list.findIndex(known));
  let name =
    start >= 0 ? take(words.slice(start + 1).filter((w, i) => i || !/^(my|our|the|some)$/.test(w))) : [];
  if (!name.length && at > 0) name = take(words.slice(0, at).reverse()).reverse();
  return name.length ? [name.slice(-3).join(" ")] : [];
}
/** Names the feed does not spell differently pass through unchanged. */
const productName = (value) => productIndex.get(key(value)) ?? String(value ?? "").trim();
const districtName = (value) => districtIndex.get(key(value)) ?? String(value ?? "").trim();
/** The product's Tamil name where the list above has one. */
const tamilName = (value) =>
  products[productName(value)]?.find((word) => /\p{Script=Tamil}/u.test(word)) ?? String(value ?? "").trim();
/** The spelling people know, for display and for matching a farm's own district. */
const officialDistrict = (value) => districts[districtName(value)]?.[0] ?? String(value ?? "").trim();
/** Whether this is a product the market reports know. */
const isProduct = (value) => productIndex.has(key(value));
module.exports = {
  isProduct,
  districtWords,
  askedProducts,
  saleName,
  tamilName,
  productName,
  districtName,
  officialDistrict,
};
