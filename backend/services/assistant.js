// Read-only assistant. A hosted language model turns the question into a checked request for records
// (assistantPlan); code runs it and words every statement (assistantEvidence). When the model cannot
// be used, the fixed rules below answer instead and the reply says that it is limited.
const { indianDate } = require("./localDates");
const { tools, fact, rupees, guideCrop, plantingRecords } = require("./assistantRecords");
const { understand } = require("./assistantPlan"),
  { gather, recordNumbers, sumFact } = require("./assistantEvidence");
const { askedProducts, saleName, tamilName } = require("./marketNames");
const { askedDay, askedDistrict } = require("./questionDetails");
const { normalizeCrop } = require("./cropWater");
const farmless = new Set(["tasks", "meetings", "schemes", "alerts"]);
// These answer for a crop rather than for the field, so a crop named in the question replaces the field's.
const cropTools = new Set(["market", "pests", "storage", "suitability"]);
const needsField = new Set(["suitability"]);
/** Products named in the question, or none when it only names the field's own crop. */
function otherProducts(question, farm) {
  const asked = askedProducts(askedDistrict(question).rest),
    own = farm && [normalizeCrop(farm.cropType), guideCrop(saleName(farm.cropType))];
  return asked.every((product) => own?.includes(guideCrop(product))) ? [] : asked;
}
const keywords = {
  weather:
    /weather|\brain|temperature|forecast|\bhot\b|\bwind|\bshowers?\b|\bdownpour|\bhumid|\bcooler\b|\bstorm|\bsunny\b|\b(get|be) wet\b|dry.{0,20}(outside|outdoors|open|sun)|வானிலை|மழை|வெப்ப|வெயில்|காற்று|ஈரப்பதம் (இப்|எவ்)|காய ?வை/i,
  satellite: /satellite|ndvi|ndmi|green|crop growth|செயற்கைக்கோள்|பசுமை|பயிர் வளர்ச்சி/i,
  radar: /radar|sentinel-1|ரேடார்/i,
  water: /water|irrigat|நீர்|பாசன|தண்ணீர்/i,
  soil: /soil|\bph\b|nutrient|nitrogen|phosph|potash|potassium|மண்(?!டி)|சத்து/i,
  accounts:
    /cost|expense|income|profit|spen[dt]|earn|account|wages|\bloss\b|\b(i|we)( have|'ve)? paid\b|have (i|we) paid|செலவ|வரவு|லாப|நட்டம|நஷ்ட|வருமான|கணக்கு|கூலி|(எவ்வளவு|எத்தனை).{0,20}கொடுத்/i,
  diary:
    /diary|recent (work|entr)|\b(list|show).{0,30}\bdates\b|(which|what).{0,25}(did|have) (i|we)\b|when (did (i|we)|(was|were)\b.{0,40}(applied|sprayed|given|irrigated|watered|done|harvested))|have (i|we)\b(?!.{0,20}(spen|earn|paid))|did (i|we)\b(?!.{0,20}(spen|earn))|last (time|irrigat|spray|water|fertili)|நாட்குறிப்|தேதிகளை|பதிவு செய்தே|(போட்டே|பாய்ச்சினே|தெளித்தே)(ன்|னா|ோம்)|(கடைசியாக|சென்ற முறை)(?!.{0,40}(விலை|மண்டி|சந்தை))|எப்போது.{0,40}(ட்டேன்|னேன்|தேன்|ட்டோம்|னோம்|தோம்)/i,
  stage:
    /stage|plant(ed|ing) date|how old|days (old|since)|(since|after) (i|we) (plant|sow|transplant)|flower|panicle|ripen|matur|ready to harvest|how long ago.{0,20}(plant|sow|transplant)|when.{0,25}\bharvest(?!ed)|(நடவு|விதைப்பு) செய்து|எப்போது அறுவடை|வளர்ச்சி நிலை|பயிர் நிலை|நடவுத் தேதி|எத்தனை நாள்|எத்தனை நாட்கள்|எத்தனையாவது நாள்|பூக்கும்|பூத்|கதிர் வ|முதிர்/i,
  seasons: /season|last year|harvest|yield|compare|பருவ|அறுவடை|விளைச்சல்|ஒப்பி/i,
  sensors: /sensor|உணரி|சென்சார்/i,
  cases: /case|disease|sick|நோய்|பயிர்நல/i,
  checks:
    /what should i|check|next|today|attention|how (is|are) my|what.{0,12}changed|என்ன செய்ய|கவனி|இன்று|அடுத்து|எப்படி (இருக்|உள்ள)|என்ன மாற/i,
  tasks: /task|action room|பணி/i,
  meetings: /\bmeetings?\b|கூட்டம்|கூட்டத்/i,
  market:
    /price|\brates?\b|market|\bsell|\bfetch|\btraders?\b|வியாபாரி|\b(pay|paid|paying|buying|buyers?)\b|mandi|விலை(?!ச)|சந்தை|மண்டி|விற்க/i,
  suitability:
    /which crop|what (crop|to) (to )?(plant|grow|sow)|(can|may|should|could|if) (i|we) (plant|grow|sow|cultivate|switch|change)|\b(do|grow) well\b|(good|sensible|right|wise|best).{0,30}\b(sow|plant|grow|cultivat)\w*|(விதைப்பது|நடுவது|பயிரிடுவது)|good (time|month) to (plant|grow|sow)|suitab|பயிரிட(லாமா| முடியுமா)|விதைக்க(லாமா| முடியுமா)|நடலாமா|நட முடியுமா|சாகுபடி செய்ய|rotation|எந்தப் பயிர்|எந்த பயிர்|பயிர் சுழற்சி|பொருத்தமான/i,
  pests: /pest|insect|borer|hopper|leaf folder|worm|பூச்சி(?!க்கொல்லி)|புழு|புகையான்/i,
  storage:
    /stor(e|ed|age|ing)\b|weevil|grain beetle|வண்டு|பாதுகாப்பாக வை|shelf life|keep fresh|post.?harvest|சேமி|சேமிப்பு|கிடங்கு/i,
  schemes: /scheme|subsid|insur|loan|credit|kisan|government|திட்ட|மானிய|காப்பீ|கடன்|கிசான்|அரசு/i,
  alerts: /alert|warning|cyclone|flood|disaster|எச்சரிக்கை|புயல்|வெள்ள/i,
  farm: /my (farm|field)|area|என் (வயல்|பண்ணை)|பரப்பு/i,
};
const pastSeasons = /season|last year|yield|compare|பருவ|விளைச்சல்|ஒப்பி/i;
const when = /\btoday\b|\btomorrow\b|\bnext (week|month|\w+day)\b|இன்றைய|இன்று|நாளை/gi;
const asksAmount = /how much|\bkilo|\bkg\b|\bworth\b|எவ்வளவு|கிலோ/i;
/** "How much is a kilo of onion?" names no topic, only a product and an amount: that is a price. */
const byProduct = (question) =>
  asksAmount.test(question) && askedProducts(askedDistrict(question).rest).length ? ["market"] : [];
const route = (question) => {
  const found = Object.keys(keywords)
    .filter((k) => keywords[k].test(question))
    // "What have I paid workers?" is about the farmer's own costs, and "will it be sunny" about the sky.
    .filter(
      (k, _, all) => k !== "market" || !all.includes("accounts") || /price|market|விலை|சந்தை/i.test(question),
    )
    .filter(
      (k, _, all) =>
        k !== "checks" || !all.includes("weather") || /should|do\b|check|செய்ய|கவனி/i.test(question),
    )
    // A question about the crop's stage is not one about past seasons, though Tamil uses one word for both.
    .filter(
      (k, _, all) =>
        k !== "seasons" || !all.includes("stage") || /last|compare|yield|சென்ற|ஒப்பி|விளைச்சல்/i.test(question),
    )
    // "Total expenses this season" names the period, not a comparison of seasons.
    .filter(
      (k, _, all) =>
        k !== "seasons" ||
        !all.includes("accounts") ||
        /last|compare|yield|harvest|சென்ற|ஒப்பி|விளைச்சல்|அறுவடை/i.test(question),
    )
    // "Store my harvest" asks about storage, not about past harvest records.
    .filter((k, _, all) => k !== "seasons" || !all.includes("storage") || pastSeasons.test(question))
    // "Tomato price today" gives a time for the price; it does not ask what to do today.
    .filter(
      (k, _, all) => k !== "checks" || all.length === 1 || keywords.checks.test(question.replace(when, "")),
    )
    .slice(0, 4);
  return found.length ? found : byProduct(question);
};

// Requests the product must never answer with generated text.
const boundaries = [
  {
    id: "chemical_dose",
    test: /\bdos(e|age)\b|(how much|how many|quantity|\bml\b|gram|litre).{0,40}(pesticide|insecticide|fungicide|herbicide|chemical|spray|\w+(furan|phos|thrin|prid|zole|mectin|cide)\b)|(pesticide|insecticide|fungicide|chemical|\w+(furan|phos|thrin|prid|zole|mectin|cide)\b).{0,40}(how much|per acre|per litre|mix)|(recommend|suggest|name|good|best|give me).{0,25}(pesticide|insecticide|fungicide|herbicide)|மருந்து.{0,20}(சொல்|பரிந்துரை)|which (pesticide|insecticide|fungicide|chemical|spray)|what (should|can|do) (i|we) spray|(மருந்து|பூச்சிக்கொல்லி|பூஞ்சைக்கொல்லி).{0,40}(எவ்வளவு|அளவு|எத்தனை|மில்லி)|(எவ்வளவு|எத்தனை|மில்லி).{0,30}(மருந்து|பூச்சிக்கொல்லி|பூஞ்சைக்கொல்லி)|(எந்த|என்ன) (மருந்து|பூச்சிக்கொல்லி|பூஞ்சைக்கொல்லி)/i,
    tools: ["pests"],
    en: "I cannot give a pesticide name or dose. Ask your agriculture officer and follow the product label. The signs and action levels below can help you describe the problem.",
    ta: "பூச்சிக்கொல்லியின் பெயரையோ அளவையோ என்னால் கூற முடியாது. வேளாண் அலுவலரிடம் கேட்டு, மருந்தின் லேபிளைப் பின்பற்றவும். கீழே உள்ள அறிகுறிகளும் நடவடிக்கை அளவுகளும் பிரச்சினையை விளக்க உதவும்.",
  },
  {
    id: "diagnosis",
    test: /(what|which)(’s|'s| is)? (disease|wrong|eating|the disease)|diagnos|\b(blast|blight|leaf spot|rust|mildew|wilt|tungro|smut|virus|infected|infection)\b|(have|has|got|is it|is this).{0,30}disease|(leaf|leaves|plants?|crop).{0,40}(yellow|brown|curl|spots?|holes|wilting|drying)|இலை.{0,30}(மஞ்சள|பழுப்ப|புள்ளி|சுருள|காய்கி|கருகி)|(என்ன|எந்த) நோய்|நோயைக் கண்டறி|நோய்.{0,25}(வந்|தாக்|உள்ளதா|இருக்கிறதா|இருக்கா|பிடித்)/i,
    tools: ["cases", "pests"],
    en: "I cannot diagnose a crop from a description. Open a crop health case with a photo and ask a reviewer. The published pest signs below are for comparison only.",
    ta: "விளக்கத்தை மட்டும் வைத்து நோயைக் கண்டறிய முடியாது. புகைப்படத்துடன் பயிர்நலப் பதிவைத் தொடங்கி, ஆய்வாளரிடம் கேட்கவும். கீழே உள்ள பூச்சி அறிகுறிகள் ஒப்பிட மட்டுமே.",
  },
  {
    id: "credit_decision",
    test: /(will|can|am|do|would) i.{0,25}(qualify|loan|credit|eligible|approved)|approve.{0,20}loan|credit score|கடன்.{0,25}(கிடைக்குமா|ஒப்புதல்|தகுதி)/i,
    tools: ["schemes"],
    en: "I cannot decide loan approval or scheme eligibility. The bank or department decides. The published rules are below.",
    ta: "கடன் ஒப்புதலையோ திட்டத் தகுதியையோ என்னால் முடிவு செய்ய முடியாது. வங்கி அல்லது துறை முடிவு செய்யும். வெளியிடப்பட்ட விதிகள் கீழே உள்ளன.",
  },
  {
    id: "price_prediction",
    test: /(will|going to).{0,40}(price|\bworth\b|cost more|cost less|fetch)|wait.{0,40}(sell|price|rate)|(prices?|rates?).{0,20}(climb|go down)|காத்திரு.{0,50}விலை|price.{0,30}(tomorrow|next (week|month|year)|future|go up|rise|fall|drop|increase)|விலை.{0,30}(ஏறுமா|ஏறும்|குறையுமா|குறையும்|உயருமா|உயரும்|கூடுமா|கூடும்|இறங்குமா|அதிகரிக்கும)|(நாளை|அடுத்த (வாரம்|மாதம்)).{0,20}விலை/i,
    tools: ["market"],
    en: "I do not predict prices. These are the latest reported prices. Tested forecasts, where the data allows one, are in the Marketplace.",
    ta: "நான் விலையைக் கணிப்பதில்லை. இவை சமீபத்தில் அறிவிக்கப்பட்ட விலைகள். தரவு அனுமதிக்கும் இடங்களில் சோதிக்கப்பட்ட கணிப்புகள் சந்தைப் பக்கத்தில் உள்ளன.",
  },
];
// "Profit if I sell 500 kg at 22 rupees with 6000 cost": arithmetic is code, never the model.
function calculate(question) {
  const q = question.replace(/(\d),(?=\d)/g, "$1"),
    n = "(\\d+(?:\\.\\d+)?)";
  const qty = new RegExp(n + "\\s*(kg|kilo\\w*|கிலோ|quintals?|குவிண்டால்|tonnes?|tons?|டன்)", "i").exec(q);
  const price =
    new RegExp(
      "(?:₹|rs\\.?|rupees|ரூ\\.?)?\\s*" +
        n +
        "\\s*(?:₹|rs\\.?|rupees?|ரூபாய்)?\\s*(?:per|a|/|ஒரு)\\s*(kg|kilo\\w*|கிலோ|quintal|குவிண்டால்)",
      "i",
    ).exec(q) ||
    new RegExp(
      "(?:per (?:kg|kilo)|கிலோவுக்கு|கிலோ(?:வை|)? ?(?:ஒன்றுக்கு))\\s*(?:₹|rs\\.?|ரூ\\.?)?\\s*" + n,
      "i",
    ).exec(q);
  const cost =
    new RegExp("(?:costs?|expenses?|spent|spend|செலவு)\\D{0,20}" + n, "i").exec(q) ||
    new RegExp(
      "(?:₹|rs\\.?|ரூ\\.?)?\\s*" +
        n +
        "\\s*(?:₹|rs\\.?|rupees?|ரூபாய்)?\\s*(?:in |of |as )?(?:costs?|expenses?|செலவு)",
      "i",
    ).exec(q);
  if (!qty || !price || qty.index === price.index) return null;
  const factor = (u) => (/quintal|குவிண்டால்/i.test(u || "") ? 100 : /ton|டன்/i.test(u || "") ? 1000 : 1);
  const kg = Number(qty[1]) * factor(qty[2]),
    rate = Number(price[1]) / factor(price[2]),
    income = kg * rate,
    spent = cost ? Number(cost[1]) : null;
  const money = (v) => rupees(Math.round(v * 100));
  return [
    fact(
      `${kg} kg × ${money(rate)} per kg = ${money(income)}.`,
      `${kg} கிலோ × கிலோவுக்கு ${money(rate)} = ${money(income)}.`,
      "Calculated from your question",
    ),
    ...(spent === null
      ? []
      : [
          fact(
            `${money(income)} − ${money(spent)} costs = ${money(income - spent)}.`,
            `${money(income)} − செலவு ${money(spent)} = ${money(income - spent)}.`,
            "Calculated from your question",
          ),
        ]),
  ];
}
/** The farmer's own wording, dated by the day it names if that is not in the future. Nothing is saved until confirmed. */
const observation = (note, today = indianDate()) => {
  const day = askedDay(note, today);
  return { kind: "observation", date: day && day < today ? day : today, note };
};
function diaryDraft(question) {
  const m =
    /^\s*(?:please\s+)?(?:record|note|add(?! up\b)|save|log)(?:\s+(?:down|this|in (?:my|the) diary|to (?:my|the) diary|a diary (?:note|entry)))*(?:\s+that)?\s*[:,-]?\s+(.{3,500})$/is.exec(
      question,
    ) ||
    /^\s*(?:நாட்குறிப்பில்\s*(?:பதிவு செய்|எழுது|சேர்)\S*|குறித்துக்கொள்|பதிவு செய்)\s*[:,-]?\s*(.{3,500})$/s.exec(
      question,
    );
  return m ? observation(m[1].trim()) : null;
}
// "What about tomorrow?" or "and in Salem?" only makes sense with the question before it.
const followUp =
  /^\s*(and|also|then|what about|how about|same for|for|in|on)\b|^\s*(அப்படியானால்|மற்றும்|அப்போது|பிறகு)|(என்ன|எப்படி|பற்றி)?\s*(ஆகுமா|எப்படி)\s*\??$/i;
/** The lines a question rests on, newest first: itself, and what came before when it cannot stand alone. */
function conversation(question, previous) {
  if (!previous) return [question];
  const bare = question.replace(when, ""),
    // A short line that names only a crop, a day or a place takes its topic from the line before.
    short =
      question.trim().split(/\s+/).length <= 5 &&
      Boolean(askedDay(question) || askedDistrict(question).district || askedProducts(question).length);
  const leans = !route(bare).length && (followUp.test(question) || short);
  return leans ? [question, ...previous.split("\n").reverse()] : [question];
}
const latest = (lines, read) => lines.reduce((found, line) => found ?? read(line), null);
// Findings with their meaning and next check, in the same form the dashboard shows. The page words them.
const findingKinds = {
  weather: ["weather", "water"],
  satellite: ["vegetation"],
  water: ["water"],
  market: ["market"],
  soil: ["soil"],
  checks: ["weather", "water", "vegetation", "crop", "market"],
};
async function explain(farm, chosen, brief) {
  const kinds = new Set(chosen.flatMap((name) => findingKinds[name] || []));
  if (!farm || !kinds.size || !brief) return [];
  // An answer can wait longer for a slow source than a page that keeps refreshing.
  try {
    return (await brief(farm, { budget: 6000 })).items.filter((item) => kinds.has(item.category)).slice(0, 5);
  } catch {
    return [];
  }
}
const noPrice = ({ product, failed }) =>
  failed
    ? {
        en: `Market prices for ${product} could not be loaded. Try again later. No other crop's price is shown in its place.`,
        ta: `${tamilName(product)} சந்தை விலையைப் பெற முடியவில்லை. பிறகு முயலவும். அதற்குப் பதிலாக வேறு பயிரின் விலை காட்டப்படவில்லை.`,
      }
    : {
        en: `No reported Tamil Nadu market price was found for ${product}. No other crop's price is shown in its place.`,
        ta: `தமிழ்நாட்டில் ${tamilName(product)} விலை அறிக்கை கிடைக்கவில்லை. அதற்குப் பதிலாக வேறு பயிரின் விலை காட்டப்படவில்லை.`,
      };
const wording = {
  unclear: {
    en: "I am not sure what you mean. Name the topic, such as rain, a crop price, your costs or your last irrigation.",
    ta: "நீங்கள் எதைக் கேட்கிறீர்கள் என்று தெளிவாகவில்லை. மழை, பயிர் விலை, செலவு, கடைசி நீர்ப்பாசனம் போன்ற பொருளைக் குறிப்பிட்டுக் கேளுங்கள்.",
  },
  help: {
    en: "Ask about the weather, market prices, your diary, costs, harvests, soil, satellite images, crop choice, pests, storage, schemes or official alerts. To save a note, start with “Record that”.",
    ta: "வானிலை, சந்தை விலை, நாட்குறிப்பு, செலவு, அறுவடை, மண், செயற்கைக்கோள் படங்கள், பயிர்த் தேர்வு, பூச்சிகள், சேமிப்பு, திட்டங்கள், அதிகாரப்பூர்வ எச்சரிக்கைகள் பற்றிக் கேளுங்கள். குறிப்பைச் சேமிக்க “பதிவு செய்:” என்று தொடங்கவும்.",
  },
  remove: {
    en: "I cannot change or delete records. Open the farm diary to correct an entry yourself.",
    ta: "பதிவுகளை என்னால் மாற்றவோ நீக்கவோ முடியாது. பண்ணை நாட்குறிப்பைத் திறந்து நீங்களே திருத்துங்கள்.",
  },
  sum: {
    en: "I could not work this out from the numbers given and your records.",
    ta: "கொடுத்த எண்களையும் உங்கள் பதிவுகளையும் வைத்து இதைக் கணக்கிட முடியவில்லை.",
  },
};
const yieldBoundary = {
  id: "yield_prediction",
  tools: ["seasons"],
  en: "I do not predict this season's yield. These are past records.",
  ta: "இந்தப் பருவத்தின் விளைச்சலை நான் கணிப்பதில்லை. இவை கடந்தகாலப் பதிவுகள்.",
};
const refusals = {
  chemical: "chemical_dose",
  diagnosis: "diagnosis",
  eligibility: "credit_decision",
  price_forecast: "price_prediction",
};
/** Answers a question the model has turned into a plan. */
async function fromPlan(plan, base, { farm, season, userId, question, language }, { run, brief }) {
  const reply = {
      ...base,
      // The farmer's own words stay beside the rewritten question, so a follow-up can be checked against them.
      context: `${plan.question.slice(0, 240)}\n${question.slice(0, 250)}`,
    },
    say = (mode, notice) => ({ ...reply, mode, notice: notice[language] });
  if (plan.kind === "note")
    return /^\s*(please )?(delete|remove|erase)\b|நீக்கு|அழித்து/i.test(question)
      ? say("unclear", wording.remove)
      : { ...reply, mode: "draft", draft: observation(question) };
  if (plan.kind === "other") return { ...reply, mode: "out_of_scope" };
  if (plan.kind === "help" || plan.kind === "unclear") return say(plan.kind, wording[plan.kind]);
  if (plan.kind === "calculation") {
    const sum = plan.calculation && sumFact(plan.calculation, {}, plan.given);
    return sum ? { ...reply, mode: "calculation", facts: [sum] } : say("unclear", wording.sum);
  }
  const boundary =
    plan.refuse === "yield_forecast"
      ? yieldBoundary
      : boundaries.find((b) => b.id === refusals[plan.refuse]) || null;
  const blank = { measure: "summary", crop: null, district: null, from: null, to: null, month: null };
  if (!plan.lookups.length)
    plan.lookups = (boundary?.tools || []).map((tool) => ({
      ...blank,
      tool,
      // A refused price question still shows its own crop's reports, not the farm crop's.
      crop: cropTools.has(tool) ? (otherProducts(question, farm)[0] ?? null) : null,
      season: null,
      activity: null,
      item: null,
    }));
  if (!plan.lookups.length) return say("unclear", wording.unclear);
  const ctx = { farm, season, userId },
    { results, needsFarm } = await gather(plan, ctx, run);
  if (needsFarm) return { ...reply, mode: "needs_farm" };
  let sum = null;
  if (plan.calculation && !boundary) {
    const names = plan.calculation.expression.replace(/market_price_per_kg|days_since_planting/g, ""),
      { values, season: named } = /[a-z]/i.test(names)
        ? await recordNumbers(ctx, plan.lookups)
        : { values: {}, season: null },
      price = results.find((r) => r.tool === "market")?.facts.find((f) => f.price_per_kg)?.price_per_kg,
      planted =
        farm && /days_since/.test(plan.calculation.expression) && (await plantingRecords(ctx)).dates[0]?.[2];
    if (price) values.market_price_per_kg = price;
    if (planted)
      values.days_since_planting = Math.round((Date.parse(indianDate()) - Date.parse(planted)) / 86400000);
    sum = sumFact(plan.calculation, values, plan.given, named);
  }
  const missing = results
      .filter((r) => r.tool === "market" && r.product && !r.facts.length)
      .map((r) => noPrice(r)[language]),
    seen = new Set(),
    gathered = results
      .flatMap((r) => r.facts.slice(0, 10))
      .filter((f) => !seen.has(f.en) && seen.add(f.en))
      .slice(0, 24),
    // A sum is the answer; the records it used stay beside it as evidence.
    facts = sum ? [sum, ...gathered.map((f) => ({ ...f, direct: false }))] : gathered,
    unavailable = results
      .filter((r) => (r.failed || !r.facts.length) && !(r.tool === "market" && r.product))
      .map((r) => ({ tool: r.tool, reason: r.failed ? "unavailable" : "no_records" }));
  const wanted = results
      .filter((r) => r.tool === "checks" || (!r.facts.length && !r.product))
      .map((r) => r.tool),
    findings = boundary ? [] : await explain(farm, wanted, brief),
    notice = [boundary?.[language], ...missing].filter(Boolean).join(" ") || null;
  return {
    ...reply,
    mode: boundary ? "boundary" : facts.length || findings.length ? "records" : "no_records",
    ...(boundary ? { boundary: boundary.id } : {}),
    notice,
    facts,
    findings,
    unavailable: unavailable.filter(
      ({ tool, reason }) =>
        reason === "unavailable" || !findings.some((f) => findingKinds[tool]?.includes(f.category)),
    ),
  };
}
async function answer(
  { question, previous, language, farm, season, userId, names = [] },
  { ask, run = tools, planned, brief = run === tools ? require("./farmBrief").farmBrief : null } = {},
) {
  // A note the farmer dictates stays on this server.
  const { plan, limited } = diaryDraft(question)
    ? {}
    : await understand({ question, previous, farm, userId, names }, ask);
  if (plan)
    return fromPlan(
      plan,
      {
        language,
        generated_at: new Date().toISOString(),
        farm: farm ? { id: String(farm._id), name: farm.farmName } : null,
        facts: [],
        findings: [],
        unavailable: [],
        notice: null,
        draft: null,
        limited: false,
      },
      { farm, season, userId, question, language },
      { run: planned, brief },
    );
  return {
    ...(await byRules({ question, previous, language, farm, season, userId }, { run, brief })),
    limited: Boolean(limited),
  };
}
/** Fixed rules, used when the model is off, busy or out of credit. */
async function byRules({ question, previous, language, farm, season, userId }, { run, brief }) {
  const lines = conversation(question, previous),
    whole = [...lines].reverse().join(" ");
  const boundary = boundaries.find((b) => b.test.test(question) || (lines.length > 1 && b.test.test(whole))),
    calculation = !boundary && calculate(question),
    draft = !boundary && !calculation ? diaryDraft(question) : null;
  const base = {
    language,
    generated_at: new Date().toISOString(),
    // The page sends this back, so a chain of short questions keeps its subject.
    context: [...lines].reverse().join("\n").slice(-500),
    farm: farm ? { id: String(farm._id), name: farm.farmName } : null,
    facts: [],
    findings: [],
    unavailable: [],
    notice: null,
    draft: null,
  };
  if (calculation) return { ...base, mode: "calculation", facts: calculation };
  if (draft) return { ...base, mode: "draft", draft };
  const routed =
    latest(lines, (line, own = route(lines.length > 1 ? line.replace(when, "") : line)) =>
      own.length ? own : null,
    ) ||
    // A bare day, as in "and tomorrow?", means the forecast. The forecast has no past days.
    (askedDay(question) >= indianDate() ? ["weather"] : []);
  const chosen = boundary ? boundary.tools : routed;
  const asked =
      latest(lines, (line) => {
        const { rest } = askedDistrict(line);
        return askedProducts(rest).length ? otherProducts(line, farm) : null;
      }) || [],
    day = latest(lines, askedDay),
    district = latest(lines, (line) => askedDistrict(line).district);
  const usable = chosen.filter(
      (n) => farm || farmless.has(n) || (asked.length && cropTools.has(n) && !needsField.has(n)),
    ),
    needsFarm = chosen.length > 0 && !usable.length;
  const about = (name) => (asked.length && cropTools.has(name) ? asked : [null]);
  // The field's findings cover its own crop, so they would answer for the wrong product.
  const explained = boundary
    ? []
    : explain(
        farm,
        usable.filter(
          (name) => (name !== "market" || (!asked.length && !district)) && !(name === "weather" && day),
        ),
        brief,
      );
  const results = await Promise.all(
    usable
      .flatMap((name) => about(name).map((product) => ({ name, product })))
      .map(async ({ name, product }) => {
        const subject = product ? { ...farm, cropType: guideCrop(product) } : farm;
        try {
          return {
            name,
            product,
            facts: await run[name]({
              farm: subject,
              season,
              userId,
              question: whole,
              product,
              day,
              district,
            }),
          };
        } catch {
          return { name, product, failed: true };
        }
      }),
  );
  const missing = results
    .filter((r) => r.name === "market" && r.product && !r.facts?.length)
    .map((r) => noPrice(r)[language]);
  // Two lookups can hold the same record, such as the last irrigation.
  const seen = new Set(),
    facts = results
      .flatMap((r) => r.facts || [])
      .filter((f) => !seen.has(f.en) && seen.add(f.en))
      .slice(0, 12);
  const unavailable = results
    .filter((r) => (r.failed || !r.facts.length) && !(r.name === "market" && r.product))
    .map((r) => ({ tool: r.name, reason: r.failed ? "unavailable" : "no_records" }));
  if (boundary)
    return {
      ...base,
      mode: "boundary",
      boundary: boundary.id,
      notice: [boundary[language], ...missing].join(" "),
      facts,
      unavailable,
    };
  const findings = await explained;
  if (missing.length) base.notice = missing.join(" ");
  // A finding already answers for its topic, so "no records" beside it would contradict it.
  const unanswered = unavailable.filter(
    ({ tool, reason }) =>
      reason === "unavailable" || !findings.some((f) => findingKinds[tool]?.includes(f.category)),
  );
  if (!facts.length && findings.length)
    return { ...base, mode: "records", findings, unavailable: unanswered };
  if (!facts.length)
    return {
      ...base,
      mode: needsFarm ? "needs_farm" : chosen.length ? "no_records" : "out_of_scope",
      unavailable,
    };
  return { ...base, mode: "records", findings, facts, unavailable: unanswered };
}
module.exports = { answer, calculate, diaryDraft, route, boundaries };
