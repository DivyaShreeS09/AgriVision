// Record lookups for the assistant. Each one returns dated statements with their source.
const { indianDate } = require("./localDates"),
  { normalizeCrop } = require("./cropWater");
const { coordinatesOf, soilEvidence, suitability } = require("./planning");
const month = () => Number(indianDate().slice(5, 7));
const fixed = (v, d = 1) => Number(v.toFixed(d));
const rupees = (paise) => "₹" + (paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const day = (value) => (value ? indianDate(new Date(value)) : null);
const clip = (value, n = 160) =>
  String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n);
const fact = (en, ta, source, time = null, url = null) => ({ en, ta, source, time, ...(url ? { url } : {}) });
const intelligence = (path, body) => require("./intelligenceService").intelligence(path, body);
const priceFact = (r) =>
  fact(
    `${r.market}: ${r.commodity} (${r.variety}) reported at ₹${fixed(r.modal_price / 100, 2)} per kg on ${r.observed_date}. This is a reported market price, not an offer.`,
    `${r.market}: ${r.commodity} (${r.variety}) ${r.observed_date} அன்று கிலோவுக்கு ₹${fixed(r.modal_price / 100, 2)}. இது அறிவிக்கப்பட்ட சந்தை விலை; வாங்கும் உறுதி அல்ல.`,
    r.source || "Reported mandi prices",
    r.observed_date,
    r.source_url,
  );
/** Newest Tamil Nadu reports of one named product, from its own district where there are any. */
async function productPrices(product, district) {
  const Price = require("../models/CommodityPrice"),
    { districtName } = require("./marketNames"),
    named = new RegExp("^" + product.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "i"),
    newest = async (where) =>
      Price.find({ state: "Tamil Nadu", commodity: named, ...where })
        .sort({ observed_date: -1 })
        .limit(3)
        .lean(),
    latest = (await newest({}))[0]?.observed_date,
    recent = indianDate(new Date(Date.now() - 2 * 86400000));
  if (!latest || latest < recent) {
    const query = { state: "Tamil Nadu", commodity: product };
    try {
      const page = await intelligence(
        "/commodity?" + new URLSearchParams({ state: query.state, crop: product }),
      );
      if (page.status === "available") await require("./commodityStorage").storeCommodityPage(page, query);
      else if (page.reason_code !== "no_matching_prices") throw new Error("Price provider unavailable");
    } catch (error) {
      // Saved reports still answer the question, with their own dates.
      if (!latest) throw error;
    }
  }
  const local = district ? await newest({ district: { $in: [district, districtName(district)] } }) : [];
  return (local.length ? local : await newest({})).map(priceFact);
}
const eventNames = {
  activity: ["field work", "களப் பணி"],
  machinery: ["machinery", "இயந்திரம்"],
  planting: ["planting", "விதைப்பு"],
  transplanting: ["transplanting", "நடவு"],
  growth_stage: ["growth stage", "வளர்ச்சி நிலை"],
  irrigation: ["irrigation", "நீர்ப்பாசனம்"],
  input: ["input use", "இடுபொருள்"],
  labour: ["labour", "கூலி வேலை"],
  expense: ["expense", "செலவு"],
  harvest: ["harvest", "அறுவடை"],
  sale: ["sale", "விற்பனை"],
  receipt: ["receipt", "வரவு"],
  observation: ["observation", "கள அவதானிப்பு"],
  storage: ["storage", "சேமிப்பு"],
  loss: ["loss", "இழப்பு"],
  transport: ["transport", "போக்குவரத்து"],
  scouting: ["scouting", "பூச்சி ஆய்வு"],
};
const seasonsOf = (farm, limit) =>
  require("../models/FarmSeason")
    .find({ farmId: farm._id })
    .select("-events.photo")
    .sort({ startDate: -1, _id: -1 })
    .limit(limit)
    .lean();
const currentSeason = async (ctx) => ctx.season || (await seasonsOf(ctx.farm, 1))[0] || null;

const tools = {
  async farm({ farm }) {
    return [
      fact(
        `${farm.farmName}: ${farm.cropType || "no crop"} on ${fixed(farm.area || 0, 2)} hectares${farm.district ? " in " + farm.district : ""}.`,
        `${farm.farmName}: ${farm.cropType || "பயிர் பதிவு இல்லை"}, ${fixed(farm.area || 0, 2)} ஹெக்டேர்${farm.district ? ", " + farm.district : ""}.`,
        "Your farm record",
        day(farm.createdAt),
      ),
    ];
  },
  async weather({ farm }) {
    const raw = await intelligence("/weather", coordinatesOf(farm)),
      w = require("./farmAssessment").weatherAssessment(raw);
    if (w.status !== "available") throw new Error("unavailable");
    const rows = [
      fact(
        `Modelled rain for ${w.period_start} to ${w.period_end}: ${w.rainfall_mm} mm in total. Reference water loss (ET0): ${w.reference_et_mm} mm.`,
        `${w.period_start} முதல் ${w.period_end} வரை கணிக்கப்பட்ட மொத்த மழை: ${w.rainfall_mm} மி.மீ. குறிப்பு நீர் இழப்பு (ET0): ${w.reference_et_mm} மி.மீ.`,
        w.source,
        w.retrieved_at,
        w.source_url,
      ),
    ];
    const high = w.forecast?.temperature_2m_max,
      low = w.forecast?.temperature_2m_min;
    if (high)
      rows.push(
        fact(
          `Forecast temperature range for the week: ${Math.min(...low)} to ${Math.max(...high)} °C.`,
          `இந்த வாரக் கணிப்பு வெப்பநிலை: ${Math.min(...low)} முதல் ${Math.max(...high)} °C வரை.`,
          w.source,
          w.retrieved_at,
          w.source_url,
        ),
      );
    return rows;
  },
  async satellite({ farm }) {
    const v = await require("./farmAssessment").vegetationAssessment(farm._id);
    if (!v.latest_acquisition) return [];
    const passes = v.cloudy_since;
    return [
      ["ndvi", "Greenness (NDVI)", "பசுமைக் குறியீடு (NDVI)"],
      ["ndmi", "Leaf moisture index (NDMI)", "இலை ஈரப்பதக் குறியீடு (NDMI)"],
    ].flatMap(([key, en, ta]) => {
      const last = v.evidence[key];
      if (!Number.isFinite(last?.value)) return [];
      const before = last.change && {
        date: last.change.previous_date,
        value: last.value - last.change.difference,
      };
      return [
        fact(
          `${en} was ${fixed(last.value, 2)} on ${last.date}${before ? `; it was ${fixed(before.value, 2)} on ${before.date}` : ""}. ${Math.round(last.coverage * 100)}% of the field was clear.${passes && key === "ndvi" ? ` ${passes} later satellite passes were too cloudy to use.` : ""}`,
          `${ta}: ${last.date} அன்று ${fixed(last.value, 2)}${before ? `; ${before.date} அன்று ${fixed(before.value, 2)}` : ""}. வயலின் ${Math.round(last.coverage * 100)}% தெளிவாகத் தெரிந்தது.${passes && key === "ndvi" ? ` அதன் பிறகு வந்த ${passes} பதிவுகளில் மேகம் மறைத்தது.` : ""}`,
          v.source,
          last.date,
        ),
      ];
    });
  },
  async radar({ farm }) {
    const rows = (await require("./radarProducts").list(farm))
      .filter((p) => p.geometry_matches && !p.controlled_fixture)
      .sort((a, b) => b.acquired_at.localeCompare(a.acquired_at))
      .slice(0, 2);
    return rows.map((p) =>
      fact(
        `Radar backscatter on ${day(p.acquired_at)}: VV ${fixed(p.metrics.VV_DB.mean)} dB, VH ${fixed(p.metrics.VH_DB.mean)} dB.`,
        `${day(p.acquired_at)} ரேடார் பின்சிதறல்: VV ${fixed(p.metrics.VV_DB.mean)} dB, VH ${fixed(p.metrics.VH_DB.mean)} dB.`,
        "Copernicus Sentinel-1",
        day(p.acquired_at),
      ),
    );
  },
  async water({ farm }) {
    const w = await require("./cropIntelligence").assessCropWater(farm);
    if (w.status !== "available") throw new Error("unavailable");
    return [
      fact(
        `Estimated crop water use for ${w.period_start} to ${w.period_end}: ${w.crop_et_mm} mm. Modelled rain: ${w.rainfall_mm} mm. Difference: ${w.rainfall_minus_crop_et_mm} mm. Soil storage and irrigation are not included.`,
        `${w.period_start} முதல் ${w.period_end} வரை பயிரின் மதிப்பிட்ட நீர்த் தேவை: ${w.crop_et_mm} மி.மீ. கணித்த மழை: ${w.rainfall_mm} மி.மீ. வேறுபாடு: ${w.rainfall_minus_crop_et_mm} மி.மீ. மண்ணில் உள்ள நீரும் பாசனமும் சேர்க்கப்படவில்லை.`,
        w.source,
        day(w.generated_at),
        w.source_url,
      ),
    ];
  },
  async soil({ farm }) {
    const e = await soilEvidence(farm),
      t = e.tests.find((x) => !x.voidedAt),
      ph = e.modeled?.properties?.find((p) => p.property === "phh2o" && Number.isFinite(p.mean)),
      rows = [];
    if (t) {
      const parts = [
        ["pH", t.ph, ""],
        ["OC", t.organicCarbonPct, "%"],
        ["N", t.nitrogenKgHa, " kg/ha"],
        ["P", t.phosphorusKgHa, " kg/ha"],
        ["K", t.potassiumKgHa, " kg/ha"],
        ["EC", t.ecDsM, " dS/m"],
      ]
        .filter((p) => Number.isFinite(p[1]))
        .map(([n, v, u]) => `${n} ${v}${u}`)
        .join(", ");
      rows.push(
        fact(
          `Soil test of ${t.sampleDate} from ${clip(t.laboratory, 60)}: ${parts}.`,
          `${t.sampleDate} மண் பரிசோதனை (${clip(t.laboratory, 60)}): ${parts}.`,
          "Your soil report",
          t.sampleDate,
        ),
      );
    }
    if (ph)
      rows.push(
        fact(
          `Map-estimated soil pH: ${fixed(ph.mean)}. This is not a laboratory result.`,
          `வரைபட மதிப்பீட்டு மண் pH: ${fixed(ph.mean)}. இது ஆய்வக முடிவு அல்ல.`,
          "ISRIC SoilGrids",
          day(e.modeled.retrieved_at),
          e.modeled.source_url,
        ),
      );
    return rows;
  },
  async accounts(ctx) {
    const s = await currentSeason(ctx);
    if (!s) return [];
    const a = require("./farmLedger").summary(s);
    const rows = [
      fact(
        `${s.name}: recorded costs ${rupees(a.expensePaise)}, recorded income ${rupees(a.receiptPaise)}.`,
        `${s.name}: பதிவு செய்த செலவு ${rupees(a.expensePaise)}, பதிவு செய்த வரவு ${rupees(a.receiptPaise)}.`,
        "Your farm accounts",
        s.startDate,
      ),
    ];
    if (a.harvestKg)
      rows.push(
        fact(
          `${s.name}: ${a.harvestKg} kg harvested, ${a.soldKg} kg sold, ${a.lossKg} kg recorded as lost.`,
          `${s.name}: அறுவடை ${a.harvestKg} கிலோ, விற்பனை ${a.soldKg} கிலோ, இழப்பு ${a.lossKg} கிலோ.`,
          "Your farm accounts",
          s.startDate,
        ),
      );
    rows.push(
      a.netMarginPaise === null
        ? fact(
            "Profit is not shown because this season's costs and income are not both marked complete.",
            "இந்தப் பருவத்தின் செலவும் வரவும் முழுமையானவை எனக் குறிக்கப்படாததால் லாபம் காட்டப்படவில்லை.",
            "Your farm accounts",
            s.startDate,
          )
        : fact(
            `${s.name}: recorded net result ${rupees(a.netMarginPaise)}.`,
            `${s.name}: பதிவுகளின்படி நிகர முடிவு ${rupees(a.netMarginPaise)}.`,
            "Your farm accounts",
            s.startDate,
          ),
    );
    return rows;
  },
  async diary(ctx) {
    const s = await currentSeason(ctx);
    if (!s) return [];
    return (s.events || [])
      .filter((e) => !e.voidedAt)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 5)
      .map((e) => {
        const n = eventNames[e.kind] || [e.kind, e.kind],
          q = e.quantity ? ` ${e.quantity} ${e.unit || ""}` : "",
          note = e.note ? ": " + clip(e.note) : "";
        return fact(
          `${e.date}, ${n[0]}${q}${note}`,
          `${e.date}, ${n[1]}${q}${note}`,
          "Your farm diary",
          e.date,
        );
      });
  },
  async seasons({ farm }) {
    const { resourceIndicators } = require("./resourceIndicators"),
      past = require("./yieldHistory").yieldHistory(farm.cropType, farm.district),
      own = (await seasonsOf(farm, 3))
        .map(resourceIndicators)
        .map((r) =>
          fact(
            `${r.name} (started ${r.start_date}): ${r.crops.join(", ") || "no crop"}; harvest ${r.harvest_kg} kg${r.yield_kg_ha ? `, ${Math.round(r.yield_kg_ha)} kg per hectare` : ""}; irrigation entries: ${r.irrigation.events}.`,
            `${r.name} (தொடக்கம் ${r.start_date}): ${r.crops.join(", ") || "பயிர் இல்லை"}; அறுவடை ${r.harvest_kg} கிலோ${r.yield_kg_ha ? `, ஹெக்டேருக்கு ${Math.round(r.yield_kg_ha)} கிலோ` : ""}; ${r.irrigation.events} நீர்ப்பாசனப் பதிவுகள்.`,
            "Your farm diary",
            r.start_date,
          ),
        );
    if (past.status !== "available") return own;
    const [first, last] = past.period,
      milled = past.milled ? [" of milled rice", " (அரிசியாக)"] : ["", ""];
    return [
      ...own,
      fact(
        `${past.recorded_district} district harvested ${past.low} to ${past.high} kg per hectare${milled[0]} between ${first} and ${last}; the middle year was ${past.median}. This is a past record, not a forecast.`,
        `${past.recorded_district} மாவட்டத்தில் ${first} முதல் ${last} வரை ஹெக்டேருக்கு ${past.low} முதல் ${past.high} கிலோ${milled[1]} விளைந்தது; நடு அளவு ${past.median}. இது கடந்தகாலப் பதிவு, கணிப்பு அல்ல.`,
        past.source,
        `${last}-12-31`,
        past.source_url,
      ),
    ];
  },
  async sensors({ farm }) {
    const names = {
      soil_moisture: ["soil moisture", "மண் ஈரப்பதம்"],
      rainfall: ["rainfall", "மழை"],
      temperature: ["temperature", "வெப்பநிலை"],
      humidity: ["humidity", "காற்றின் ஈரப்பதம்"],
      water_level: ["water level", "நீர்மட்டம்"],
      irrigation_flow: ["irrigation flow", "பாசன நீரோட்டம்"],
    };
    const seen = new Set(),
      rows = (await require("./sensorEvidence").recentSensorEvidence(farm._id)).readings.filter(
        (r) => !seen.has(r.quantity) && seen.add(r.quantity),
      );
    return rows.map((r) =>
      fact(
        `Sensor ${names[r.quantity][0]}: ${r.value} ${r.unit} at one point.`,
        `உணரி ${names[r.quantity][1]}: ஓரிடத்தில் ${r.value} ${r.unit}.`,
        "Your field sensor",
        r.observedAt.toISOString(),
      ),
    );
  },
  async cases({ farm }) {
    const status = {
      open: ["open", "திறந்துள்ளது"],
      awaiting_farmer: ["waiting for your reply", "உங்கள் பதிலுக்குக் காத்திருக்கிறது"],
      reviewed: ["reviewed", "ஆய்வு முடிந்தது"],
      closed: ["closed", "முடிக்கப்பட்டது"],
    };
    return (
      await require("../models/CropCase").find({ farmId: farm._id }).sort({ updatedAt: -1 }).limit(3).lean()
    ).map((c) =>
      fact(
        `Crop health case for ${clip(c.crop, 60)}: ${status[c.status][0]}, updated ${day(c.updatedAt)}.`,
        `${clip(c.crop, 60)} பயிர்நலப் பதிவு: ${status[c.status][1]}; ${day(c.updatedAt)} அன்று புதுப்பிக்கப்பட்டது.`,
        "Your crop health cases",
        day(c.updatedAt),
      ),
    );
  },
  async checks({ farm }) {
    const names = {
      water: ["Check soil and water", "மண்ணையும் நீரையும் பார்க்கவும்"],
      vegetation: ["Walk the field and look at crop growth", "வயலில் நடந்து பயிர் வளர்ச்சியைப் பார்க்கவும்"],
      rainfall: ["Compare recent rain with soil moisture", "சமீபத்திய மழையை மண் ஈரப்பதத்துடன் ஒப்பிடவும்"],
      weather: ["Review the weather outlook", "வானிலைக் கணிப்பைப் பார்க்கவும்"],
      crop: ["Review the crop stage or field note", "பயிர் நிலை அல்லது களக் குறிப்பைப் பார்க்கவும்"],
      soil: ["Review soil information", "மண் தகவலைப் பார்க்கவும்"],
      market: ["Compare market reports", "சந்தை விலைகளை ஒப்பிடவும்"],
    };
    const twin = await require("../models/FarmTwin").findById(farm._id).select("plan").lean();
    return (twin?.plan?.actions || [])
      .filter((a) => a.status === "proposed" && names[a.category])
      .slice(0, 4)
      .map((a) =>
        fact(
          `Suggested check: ${names[a.category][0]}.`,
          `பரிந்துரைத்த சோதனை: ${names[a.category][1]}.`,
          "Your field plan",
          day(twin.plan.publishedAt),
        ),
      );
  },
  async tasks({ userId }) {
    const rows = await require("../models/ActionTask")
      .find({ assignedTo: userId, status: { $ne: "completed" } })
      .sort({ deadline: 1, _id: -1 })
      .limit(5)
      .lean();
    return rows.map((t) =>
      fact(
        `Open task: ${clip(t.title)}${t.deadline ? `, due ${day(t.deadline)}` : ""}.`,
        `முடிக்காத பணி: ${clip(t.title)}${t.deadline ? `, கடைசி நாள் ${day(t.deadline)}` : ""}.`,
        "Your action rooms",
        day(t.createdAt),
      ),
    );
  },
  async market({ farm, product }) {
    if (product) return productPrices(product, farm?.district);
    const crop = normalizeCrop(farm.cropType);
    if (!crop) return [];
    const names =
      {
        rice: "paddy|rice",
        maize: "maize",
        groundnut: "groundnut",
        brinjal: "brinjal",
        bajra: "bajra",
        sorghum: "jowar|sorghum",
        cotton: "cotton",
      }[crop] || crop.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const Price = require("../models/CommodityPrice"),
      match = { state: "Tamil Nadu", commodity: new RegExp("^(" + names + ")", "i") };
    const local = farm.district
      ? await Price.find({
          ...match,
          district: { $in: [farm.district, require("./marketNames").districtName(farm.district)] },
        })
          .sort({ observed_date: -1 })
          .limit(3)
          .lean()
      : [];
    const rows = local.length ? local : await Price.find(match).sort({ observed_date: -1 }).limit(3).lean();
    return rows.map(priceFact);
  },
  async suitability({ farm }) {
    const [wet, dry] = await Promise.all(
      [true, false].map((irrigated) => suitability(farm, { sowingMonth: month(), irrigated })),
    );
    if (wet.status !== "available" || dry.status !== "available") throw new Error("unavailable");
    const own = wet.crops.find((c) => c.key === normalizeCrop(farm.cropType)),
      rain = (key) => dry.crops.find((c) => c.key === key).score;
    return [...new Set([...wet.crops.slice(0, 3), ...(own ? [own] : [])])].map((c) =>
      fact(
        `${c.key}: match score if sown this month is ${c.score} of 100 with full irrigation and ${rain(c.key)} on rain alone. This compares climate and soil limits; it is not a yield forecast.`,
        `${c.tamil}: இந்த மாதம் விதைத்தால் பொருத்த மதிப்பெண் 100க்கு முழுப் பாசனத்துடன் ${c.score}, மழையை மட்டும் நம்பினால் ${rain(c.key)}. இது காலநிலை, மண் ஒப்பீடு மட்டுமே; விளைச்சல் கணிப்பு அல்ல.`,
        "FAO EcoCrop + NASA POWER",
        wet.reference.retrieved_on || null,
      ),
    );
  },
  async pests({ farm }) {
    const data = require("../data/pests.json"),
      crop = normalizeCrop(farm?.cropType),
      list = data.crops[crop] || [];
    if (!list.length)
      return [
        fact(
          "Pest guidance for this crop is on the Tamil Nadu Agricultural University portal.",
          "இந்தப் பயிருக்கான பூச்சி மேலாண்மை வழிகாட்டி தமிழ்நாடு வேளாண்மைப் பல்கலைக்கழக இணையதளத்தில் உள்ளது.",
          data.source,
          data.verified_on,
          data.guides[crop] || data.index_url,
        ),
      ];
    return list.map((p) =>
      fact(
        `${p.name.en}: ${p.signs.en}${p.threshold ? ` Action level: ${p.threshold.en}` : ""}`,
        `${p.name.ta}: ${p.signs.ta}${p.threshold ? ` நடவடிக்கை அளவு: ${p.threshold.ta}` : ""}`,
        data.source,
        data.verified_on,
        p.url,
      ),
    );
  },
  async storage({ farm }) {
    const guide = require("./storageGuide").storageGuide(farm?.cropType),
      range = ([low, high]) => (low === high ? `${low}` : `${low}–${high}`);
    if (guide.kind === "dry")
      return [
        fact(
          `Dry the crop to ${range(guide.moisture_percent)}% moisture to store it for ${range(guide.months)} months. ${guide.steps.en.join(" ")}`,
          `${range(guide.months)} மாதங்கள் சேமிக்க ஈரப்பதம் ${range(guide.moisture_percent)}% ஆகும் வரை உலர்த்தவும். ${guide.steps.ta.join(" ")}`,
          guide.source,
          guide.verified_on,
          guide.url,
        ),
      ];
    if (guide.kind === "fresh")
      return guide.conditions.map((c) =>
        fact(
          `${c.form ? `${c.form.en}: ` : ""}keeps about ${range(c.days)} days at ${range(c.celsius)} °C and ${range(c.humidity)}% humidity. In open air at Tamil Nadu temperatures it keeps for less time.`,
          `${c.form ? `${c.form.ta}: ` : ""}${range(c.celsius)} °C, ${range(c.humidity)}% ஈரப்பதத்தில் சுமார் ${range(c.days)} நாட்கள் இருக்கும். தமிழ்நாட்டின் திறந்தவெளி வெப்பத்தில் குறைவான நாட்களே தாங்கும்.`,
          guide.source,
          guide.verified_on,
          guide.url,
        ),
      );
    return [];
  },
  async schemes({ question }) {
    const data = require("../data/schemes.json"),
      topics = {
        insurance: /insur|காப்பீ/i,
        irrigation: /irrigat|drip|sprink|pump|solar|motor|பாசன|சொட்டு|பம்ப|மோட்டா|சூரிய|சோலார்/i,
        credit: /loan|credit|kcc|கடன்/i,
        income: /kisan samman|pm.?kisan|income|உதவித்தொகை|கிசான்/i,
        machinery: /machine|tractor|equipment|இயந்திர|டிராக்டர்|கருவி/i,
      };
    const wanted = Object.keys(topics).filter((k) => topics[k].test(question)),
      rows = data.schemes
        .filter((s) => s.evidence === "read" && (!wanted.length || wanted.includes(s.topic)))
        .slice(0, wanted.length ? 3 : 7);
    return rows.map((s) =>
      fact(
        `${s.name}: ${s.benefit.en}${wanted.length ? ` Who: ${s.eligibility.en} Note: ${s.limits.en}` : ""}`,
        `${s.name}: ${s.benefit.ta}${wanted.length ? ` யாருக்கு: ${s.eligibility.ta} குறிப்பு: ${s.limits.ta}` : ""}`,
        s.authority,
        data.verified_on,
        s.link,
      ),
    );
  },
  async alerts({ farm }) {
    const r = await require("./officialAlerts").officialAlerts(farm?.district);
    if (r.status === "unavailable") throw new Error("unavailable");
    if (!r.alerts.length)
      return [
        fact(
          "No official Tamil Nadu alert was active in the national feed at the last check.",
          "கடைசியாகப் பார்த்தபோது தேசிய எச்சரிக்கைத் தளத்தில் தமிழ்நாட்டுக்கான அதிகாரப்பூர்வ எச்சரிக்கை எதுவும் இல்லை.",
          "NDMA SACHET",
          r.retrieved_at,
          r.source_url,
        ),
      ];
    return r.alerts
      .slice(0, 3)
      .map((a) =>
        fact(
          `${a.issuer}: ${clip(a.message, 400)} Valid until ${a.expires_at}.`,
          `${a.issuer}: ${clip(a.message, 400)} செல்லுபடியாகும் வரை: ${a.expires_at}.`,
          "NDMA SACHET",
          a.starts_at,
          a.source_url,
        ),
      );
  },
};

module.exports = { tools, fact, rupees };
