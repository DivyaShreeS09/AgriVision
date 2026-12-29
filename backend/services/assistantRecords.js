// Record lookups for the assistant. Each one returns dated statements with their source.
const { indianDate } = require("./localDates"),
  { normalizeCrop, cropStageWindow } = require("./cropWater");
const {
  askedDay,
  askedMonth,
  askedDistrict,
  askedWork,
  spentOn,
  tamilDistrict,
} = require("./questionDetails");
const { saleName, tamilName, districtName, officialDistrict } = require("./marketNames");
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
const daysAgo = (date) => Math.round((Date.parse(indianDate()) - Date.parse(date)) / 86400000);
const priceFact = (r) => {
  const place = `${r.market}, ${officialDistrict(r.district)}`,
    age = daysAgo(r.observed_date),
    old =
      age > 0
        ? [
            ` That is the latest report, ${age} day${age === 1 ? "" : "s"} old.`,
            ` இதுவே கடைசி அறிக்கை; ${age} நாள் பழையது.`,
          ]
        : ["", ""];
  const stated = fact(
    `${place}: ${r.commodity} (${r.variety}) reported at ₹${fixed(r.modal_price / 100, 2)} per kg on ${r.observed_date}.${old[0]} This is a reported market price, not an offer.`,
    `${r.market}, ${tamilDistrict(r.district)}: ${tamilName(r.commodity)} (${r.variety}) ${r.observed_date} அன்று கிலோவுக்கு ₹${fixed(r.modal_price / 100, 2)}.${old[1]} இது அறிவிக்கப்பட்ட சந்தை விலை; வாங்கும் உறுதி அல்ல.`,
    r.source || "Reported mandi prices",
    r.observed_date,
    r.source_url,
  );
  return { ...stated, price_per_kg: r.modal_price / 100 };
};
/** Newest Tamil Nadu reports of one named product: the district asked about, then the field's own. */
async function productPrices(product, district, asked = null, on = null) {
  const Price = require("../models/CommodityPrice"),
    named = new RegExp("^" + product.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "i"),
    newest = async (where) =>
      Price.find({ state: "Tamil Nadu", commodity: named, ...where })
        .sort({ observed_date: -1 })
        .limit(3)
        .lean(),
    within = (name) => ({ district: { $in: [name, districtName(name)] } }),
    recent = indianDate(new Date(Date.now() - 2 * 86400000)),
    dated = [];
  // Saved reports still answer the question when the feed fails, with their own dates.
  const refresh = async (place) => {
    const latest = (await newest(place ? within(place) : {}))[0]?.observed_date;
    if (latest >= recent) return;
    const query = {
      state: "Tamil Nadu",
      commodity: product,
      ...(place ? { district: districtName(place) } : {}),
    };
    try {
      const { commodity: crop, ...rest } = query,
        page = await intelligence("/commodity?" + new URLSearchParams({ ...rest, crop }));
      if (page.status === "available") await require("./commodityStorage").storeCommodityPage(page, query);
      else if (page.reason_code !== "no_matching_prices") throw new Error("Price provider unavailable");
    } catch (error) {
      if (!latest) throw error;
    }
  };
  const home = asked || district;
  // The field's own district first: a statewide search stops at the newest day anywhere.
  await refresh(home);
  if (on && on < indianDate()) {
    const place = asked ? within(asked) : {};
    let rows = await newest({ ...place, observed_date: on });
    if (!rows.length && daysAgo(on) <= 30) {
      const query = { state: "Tamil Nadu", commodity: product, date: on };
      const page = await intelligence(
        "/commodity?" + new URLSearchParams({ state: query.state, crop: product, date: on }),
      ).catch(() => null);
      if (page?.status === "available") {
        await require("./commodityStorage").storeCommodityPage(page, query);
        rows = await newest({ ...place, observed_date: on });
      }
    }
    if (rows.length) return rows.map(priceFact);
    dated.push(
      fact(
        `No ${product} price is recorded for ${on}. The latest reports are below, with their own dates.`,
        `${on} க்கு ${tamilName(product)} விலைப் பதிவு இல்லை. கடைசி அறிக்கைகள் அவற்றின் தேதியுடன் கீழே உள்ளன.`,
        "Reported mandi prices",
      ),
    );
  }
  const local = home ? await newest(within(home)) : [];
  if (local.length) return [...dated, ...local.map(priceFact)];
  if (home) await refresh();
  const others = (await newest({})).map(priceFact);
  if (!others.length || !home) return others.length ? [...dated, ...others] : [];
  return [
    ...dated,
    fact(
      `No ${product} price is reported for ${officialDistrict(home)}. The prices below are from other districts and may not apply there.`,
      `${tamilDistrict(home)} மாவட்டத்தில் ${tamilName(product)} விலை அறிக்கை இல்லை. கீழே உள்ளவை வேறு மாவட்ட விலைகள்; அங்கு பொருந்தாமல் இருக்கலாம்.`,
      "Reported mandi prices",
    ),
    ...others,
  ];
}
/** The best or lowest reports of the past week in the whole state, one line for each market. */
async function rankedPrices(product, lowest = false) {
  await productPrices(product, null);
  const named = new RegExp("^" + product.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "i"),
    since = indianDate(new Date(Date.now() - 7 * 86400000)),
    rows = await require("../models/CommodityPrice")
      .find({ state: "Tamil Nadu", commodity: named, observed_date: { $gte: since } })
      .sort({ observed_date: -1 })
      .limit(500)
      .lean(),
    newest = [...new Map([...rows].reverse().map((r) => [r.market + "|" + r.district, r])).values()];
  if (newest.length < 2) return null;
  newest.sort((a, b) => (lowest ? 1 : -1) * (a.modal_price - b.modal_price));
  return [
    fact(
      `Among ${newest.length} Tamil Nadu markets that reported ${product} since ${since}, the ${lowest ? "lowest" : "highest"} are below. Varieties and grades differ, and transport is not counted.`,
      `${since} முதல் ${tamilName(product)} விலையை அறிக்கையிட்ட ${newest.length} தமிழ்நாட்டுச் சந்தைகளில் ${lowest ? "குறைந்த" : "அதிக"} விலைகள் கீழே உள்ளன. ரகமும் தரமும் வேறுபடலாம்; போக்குவரத்துச் செலவு சேர்க்கப்படவில்லை.`,
      newest[0].source || "Reported mandi prices",
      newest[0].observed_date,
    ),
    ...newest.slice(0, 3).map(priceFact),
  ];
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
/** Planting dates from every record that holds one, so a disagreement is shown and not hidden. */
async function plantingRecords(ctx) {
  const [profile, season] = await Promise.all([
    require("../models/CropProfile").findOne({ farmId: ctx.farm._id }).lean(),
    currentSeason(ctx),
  ]);
  const own = normalizeCrop(ctx.farm.cropType),
    grown = season?.crops?.find((c) => c.plantingDate && normalizeCrop(c.crop) === own),
    entry = (season?.events || [])
      .filter((e) => !e.voidedAt && ["planting", "transplanting"].includes(e.kind))
      .sort((a, b) => b.date.localeCompare(a.date))[0];
  return {
    profile: profile && normalizeCrop(profile.crop) === own ? profile : null,
    dates: [
      profile && normalizeCrop(profile.crop) === own && ["crop plan", "பயிர்த் திட்டம்", profile.plantingDate],
      grown && ["season record", "பருவப் பதிவு", grown.plantingDate],
      entry && ["diary", "நாட்குறிப்பு", entry.date],
    ].filter(Boolean),
  };
}
const ratingNames = {
  low: ["low", "குறைவு"],
  medium: ["medium", "நடுத்தரம்"],
  high: ["high", "அதிகம்"],
};
const eventFact = (e) => {
  const n = eventNames[e.kind] || [e.kind, e.kind],
    q =
      (e.quantity ? ` ${e.quantity} ${e.unit || ""}` : "") +
      (e.amountPaise ? ` ${rupees(e.amountPaise)}` : "") +
      (e.category ? ` (${clip(e.category, 40)})` : ""),
    note = e.note ? ": " + clip(e.note) : "";
  return fact(`${e.date}, ${n[0]}${q}${note}`, `${e.date}, ${n[1]}${q}${note}`, "Your farm diary", e.date);
};
const currentSeason = async (ctx) => ctx.season || (await seasonsOf(ctx.farm, 1))[0] || null;

/** One day of the forecast. A day outside it is said to be outside, never filled in from another day. */
function dayWeather(w, date) {
  const i = w.forecast.time.indexOf(date),
    from = i === 0 && w.first_day_from ? w.first_day_from.slice(11) : null,
    when = date === indianDate() ? ["Today", "இன்று"] : ["On", "அன்று"],
    say = (en, ta) => ({ ...fact(en, ta, w.source, w.retrieved_at, w.source_url), direct: true });
  if (i < 0)
    return say(
      `There is no forecast here for ${date}. This one covers ${w.period_start} to ${w.period_end}.`,
      `${date} க்கான கணிப்பு இங்கு இல்லை. இது ${w.period_start} முதல் ${w.period_end} வரை மட்டுமே.`,
    );
  const rain = fixed(w.forecast.precipitation_sum[i]),
    high = w.forecast.temperature_2m_max?.[i],
    low = w.forecast.temperature_2m_min?.[i],
    heat = high == null ? ["", ""] : [` ${low} to ${high} °C.`, ` வெப்பநிலை ${low} முதல் ${high} °C.`],
    // 2.5 mm is the India Meteorological Department's limit for a rainy day.
    wet =
      rain >= 2.5
        ? [
            `rain is forecast, about ${rain} mm.${heat[0]} Check soil moisture before watering.`,
            `மழை கணிக்கப்பட்டுள்ளது, சுமார் ${rain} மி.மீ.${heat[1]} நீர் பாய்ச்சும் முன் மண் ஈரத்தைப் பார்க்கவும்.`,
          ]
        : [
            `little or no rain is forecast (${rain} mm).${heat[0]} Check soil moisture at root depth.`,
            `மழை இல்லை அல்லது மிகக் குறைவு (${rain} மி.மீ.).${heat[1]} வேர் ஆழத்தில் மண் ஈரத்தைப் பார்க்கவும்.`,
          ];
  return say(
    `${from ? `For the rest of today, ${date} from ${from}` : when[0] === "Today" ? `Today, ${date}` : `On ${date}`}, ${wet[0]} This is a forecast for the area, not a field measurement.`,
    `${from ? `இன்று மீதமுள்ள நேரத்தில் (${date}, ${from} முதல்)` : when[0] === "Today" ? `இன்று (${date})` : `${date} அன்று`} ${wet[1]} இது பகுதிக்கான கணிப்பு; வயல் அளவீடு அல்ல.`,
  );
}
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
  async weather({ farm, question = "", day: asked = askedDay(question), district }) {
    const raw = await intelligence("/weather", coordinatesOf(farm)),
      w = require("./farmAssessment").weatherAssessment(raw);
    if (w.status !== "available") throw new Error("unavailable");
    const rows = [
      ...(district && district !== officialDistrict(farm.district)
        ? [
            {
              ...fact(
                `This forecast is for ${farm.farmName}, not for ${district}.`,
                `இந்தக் கணிப்பு ${farm.farmName} வயலுக்கானது; ${district} மாவட்டத்துக்கு அல்ல.`,
                "Your farm record",
              ),
              direct: true,
            },
          ]
        : []),
      ...(asked ? [dayWeather(w, asked)] : []),
      ...(/\bwind|spray|humid|காற்று|தெளிக்க|ஈரப்பதம்/i.test(question)
        ? [
            {
              ...fact(
                "Wind and humidity are not in this daily summary. See them under Monitoring, Weather and soil, and check the wind before spraying.",
                "இந்த நாள் சுருக்கத்தில் காற்றும் ஈரப்பதமும் இல்லை. கண்காணிப்புப் பக்கத்தின் வானிலை, மண் பகுதியில் பார்க்கவும்; தெளிக்கும் முன் காற்றைச் சரிபார்க்கவும்.",
                w.source,
                w.retrieved_at,
              ),
              direct: true,
            },
          ]
        : []),
      fact(
        `Modelled rain for ${w.period_start} to ${w.period_end}: ${w.rainfall_mm} mm in total. ${w.reference_et_mm == null ? "This backup forecast does not report reference water loss (ET0)." : `Reference water loss (ET0): ${w.reference_et_mm} mm.`}`,
        `${w.period_start} முதல் ${w.period_end} வரை கணிக்கப்பட்ட மொத்த மழை: ${w.rainfall_mm} மி.மீ. ${w.reference_et_mm == null ? "இந்த மாற்று முன்னறிவிப்பில் குறிப்பு நீர் இழப்பு (ET0) இல்லை." : `குறிப்பு நீர் இழப்பு (ET0): ${w.reference_et_mm} மி.மீ.`}`,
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
          `${en} was ${fixed(last.value, 2)} on ${last.date}${before ? `; it was ${fixed(before.value, 2)} on ${before.date}` : ""}. ${Math.round(last.coverage * 100)}% of the field was clear.${passes && key === "ndvi" ? ` ${passes} later satellite ${passes === 1 ? "pass was" : "passes were"} too cloudy to use.` : ""}`,
          `${ta}: ${last.date} அன்று ${fixed(last.value, 2)}${before ? `; ${before.date} அன்று ${fixed(before.value, 2)}` : ""}. வயலின் ${Math.round(last.coverage * 100)}% தெளிவாகத் தெரிந்தது.${passes && key === "ndvi" ? ` அதன் பிறகு வந்த ${passes === 1 ? "ஒரு பதிவில்" : passes + " பதிவுகளில்"} மேகம் மறைத்தது.` : ""}`,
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
  async water(ctx) {
    const { farm } = ctx,
      [w, season, { dates }] = await Promise.all([
        require("./cropIntelligence").assessCropWater(farm),
        currentSeason(ctx),
        plantingRecords(ctx),
      ]);
    const last = (season?.events || [])
        .filter((e) => !e.voidedAt && e.kind === "irrigation")
        .sort((a, b) => b.date.localeCompare(a.date))[0],
      irrigated = last ? [eventFact(last)] : [];
    if (w.status !== "available") {
      if (dates.length && !irrigated.length) throw new Error("unavailable");
      return dates.length
        ? irrigated
        : [
            fact(
              "The crop's water need cannot be worked out without a planting date. Add it in crop planning. Until then, check soil moisture at root depth.",
              "நடவுத் தேதி இல்லாமல் பயிரின் நீர்த் தேவையைக் கணக்கிட முடியாது. பயிர்த் திட்டத்தில் சேர்க்கவும். அதுவரை வேர் ஆழத்தில் மண் ஈரத்தைப் பார்க்கவும்.",
              "Your farm record",
            ),
            ...irrigated,
          ];
    }
    return [
      fact(
        `Estimated crop water use for ${w.period_start} to ${w.period_end}: ${w.crop_et_mm} mm. Modelled rain: ${w.rainfall_mm} mm. Difference: ${w.rainfall_minus_crop_et_mm} mm. Soil storage and irrigation are not included.`,
        `${w.period_start} முதல் ${w.period_end} வரை பயிரின் மதிப்பிட்ட நீர்த் தேவை: ${w.crop_et_mm} மி.மீ. கணித்த மழை: ${w.rainfall_mm} மி.மீ. வேறுபாடு: ${w.rainfall_minus_crop_et_mm} மி.மீ. மண்ணில் உள்ள நீரும் பாசனமும் சேர்க்கப்படவில்லை.`,
        w.source,
        day(w.generated_at),
        w.source_url,
      ),
      ...irrigated,
    ];
  },
  async stage(ctx) {
    const { profile, dates } = await plantingRecords(ctx);
    if (!dates.length)
      return [
        fact(
          `No planting date is recorded for ${ctx.farm.cropType || "this field"}, so its stage is not known. Add the date in crop planning.`,
          `${ctx.farm.cropType || "இந்த வயலுக்கு"} நடவுத் தேதி பதிவாகவில்லை; அதனால் பயிர் நிலை தெரியாது. பயிர்த் திட்டத்தில் தேதியைச் சேர்க்கவும்.`,
          "Your farm record",
        ),
      ];
    const rows = [];
    if (new Set(dates.map((d) => d[2])).size > 1)
      rows.push(
        fact(
          `Your records give different planting dates: ${dates.map((d) => `${d[2]} in the ${d[0]}`).join(", ")}. Correct the wrong one, because crop stage and water need depend on it.`,
          `உங்கள் பதிவுகளில் நடவுத் தேதிகள் வேறுபடுகின்றன: ${dates.map((d) => `${d[1]}: ${d[2]}`).join(", ")}. பயிர் நிலையும் நீர்த் தேவையும் இதைச் சார்ந்தவை; தவறானதைத் திருத்தவும்.`,
          "Your farm record",
        ),
      );
    const [, , planted] = dates[0],
      stage = profile && cropStageWindow(planted, profile.stageDurations, indianDate()),
      tamil = {
        Initial: "தொடக்க நிலை",
        Development: "வளர்ச்சி நிலை",
        "Mid-season": "நடுப்பருவ நிலை",
        "Late-season": "இறுதிப் பருவ நிலை",
      };
    rows.push(
      stage
        ? fact(
            `Day ${stage.days_after_planting} since planting on ${planted}: ${stage.stage.toLowerCase()} stage, until about ${stage.stage_end}. This is counted from your dates, not seen in the field.`,
            `${planted} அன்று நட்டதிலிருந்து ${stage.days_after_planting} ஆம் நாள்: ${tamil[stage.stage]}, சுமார் ${stage.stage_end} வரை. இது உங்கள் தேதிகளிலிருந்து கணக்கிடப்பட்டது; வயலில் பார்த்தது அல்ல.`,
            "Your farm record",
            planted,
          )
        : fact(
            `Planted on ${planted}, ${daysAgo(planted)} days ago. The crop's stage lengths are not recorded, or the recorded crop period is over.`,
            `${planted} அன்று நடப்பட்டது; ${daysAgo(planted)} நாட்கள் ஆகின்றன. பயிர் நிலைகளின் காலம் பதிவாகவில்லை, அல்லது பதிவான பயிர்க் காலம் முடிந்துவிட்டது.`,
            "Your farm record",
            planted,
          ),
    );
    return rows;
  },
  async soil({ farm }) {
    const e = await soilEvidence(farm),
      t = e.tests.find((x) => !x.voidedAt),
      ph = e.modeled?.properties?.find((p) => p.property === "phh2o" && Number.isFinite(p.mean)),
      rows = [];
    if (t) {
      const parts = (language) =>
        [
          ["pH", "ph", ""],
          ["OC", "organicCarbonPct", "%"],
          ["N", "nitrogenKgHa", " kg/ha"],
          ["P", "phosphorusKgHa", " kg/ha"],
          ["K", "potassiumKgHa", " kg/ha"],
          ["EC", "ecDsM", " dS/m"],
        ]
          .filter(([, field]) => Number.isFinite(t[field]))
          .map(([n, field, u]) => {
            const rating = ratingNames[t.ratings?.[field]]?.[language];
            return `${n} ${t[field]}${u}${rating ? ` (${rating})` : ""}`;
          })
          .join(", ");
      rows.push(
        fact(
          `Soil test of ${t.sampleDate} from ${clip(t.laboratory, 60)}: ${parts(0)}.`,
          `${t.sampleDate} மண் பரிசோதனை (${clip(t.laboratory, 60)}): ${parts(1)}.`,
          "Your soil report",
          t.sampleDate,
        ),
      );
    }
    const low = ph?.["Q0.05"],
      high = ph?.["Q0.95"],
      ranged = Number.isFinite(low) && Number.isFinite(high);
    if (t && Number.isFinite(t.ph) && ranged && (t.ph < low || t.ph > high))
      rows.push(
        fact(
          `Your soil test (pH ${t.ph}) and the soil map (pH ${fixed(low)} to ${fixed(high)}) disagree. Trust the soil test for this field.`,
          `உங்கள் மண் பரிசோதனையும் (pH ${t.ph}) மண் வரைபடமும் (pH ${fixed(low)} முதல் ${fixed(high)}) வேறுபடுகின்றன. இந்த வயலுக்குப் பரிசோதனை முடிவையே நம்பவும்.`,
          "Your soil report",
          t.sampleDate,
        ),
      );
    if (ph)
      rows.push(
        fact(
          `Map-estimated soil pH: ${fixed(ph.mean)}${ranged ? `, likely between ${fixed(low)} and ${fixed(high)}` : ""}. The map uses 250 m squares, larger than most fields. This is not a laboratory result.${t ? " For this field, trust your soil test over the map." : " Get a soil test before spending on fertiliser."}`,
          `வரைபட மதிப்பீட்டு மண் pH: ${fixed(ph.mean)}${ranged ? `; ${fixed(low)} முதல் ${fixed(high)} வரை இருக்கலாம்` : ""}. வரைபடத்தின் கட்டம் 250 மீட்டர்; பெரும்பாலான வயல்களை விடப் பெரியது. இது ஆய்வக முடிவு அல்ல.${t ? " இந்த வயலுக்கு வரைபடத்தை விட உங்கள் மண் பரிசோதனையையே நம்பவும்." : " உரத்துக்குச் செலவிடும் முன் மண் பரிசோதனை செய்யவும்."}`,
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
    const kind = askedWork(ctx.question || ""),
      spent = kind ? (s.events || []).filter((e) => !e.voidedAt && e.amountPaise && spentOn(kind, e)) : [];
    if (spent.length && !["sale", "harvest"].includes(kind))
      rows.unshift(
        fact(
          `${s.name}: ${rupees(spent.reduce((n, e) => n + e.amountPaise, 0))} recorded for ${eventNames[kind][0]} in ${spent.length} entr${spent.length === 1 ? "y" : "ies"}.`,
          `${s.name}: ${eventNames[kind][1]}க்குப் பதிவான செலவு ${rupees(spent.reduce((n, e) => n + e.amountPaise, 0))} (${spent.length} பதிவுகள்).`,
          "Your farm accounts",
          spent
            .map((e) => e.date)
            .sort()
            .at(-1),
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
    const kind = askedWork(ctx.question || ""),
      all = (s.events || []).filter((e) => !e.voidedAt).sort((a, b) => b.date.localeCompare(a.date)),
      rows = kind ? all.filter((e) => e.kind === kind) : all;
    if (kind && !rows.length)
      return [
        fact(
          `No ${eventNames[kind][0]} is recorded in ${s.name}.`,
          `${s.name} பருவத்தில் ${eventNames[kind][1]} பதிவு இல்லை.`,
          "Your farm diary",
          s.startDate,
        ),
      ];
    return rows.slice(0, 5).map(eventFact);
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
        `${past.recorded_district} district harvested ${past.low} to ${past.high} kg per hectare${milled[0]} between ${first} and ${last}; the median was ${past.median}. This is a past record, not a forecast.`,
        `${tamilDistrict(past.recorded_district)} மாவட்டத்தில் ${first} முதல் ${last} வரை ஹெக்டேருக்கு ${past.low} முதல் ${past.high} கிலோ${milled[1]} விளைந்தது; நடு அளவு ${past.median}. இது கடந்தகாலப் பதிவு, கணிப்பு அல்ல.`,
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
  async meetings({ userId }) {
    const rows = await require("../models/Meeting")
        .find({
          $or: [{ organizer: userId }, { participants: userId }],
          status: { $in: ["scheduled", "ongoing"] },
          endTime: { $gte: new Date() },
        })
        .sort({ startTime: 1 })
        .limit(3)
        .populate("participants", "name")
        .lean(),
      at = (date, locale) =>
        new Date(date).toLocaleString(locale, {
          timeZone: "Asia/Kolkata",
          day: "numeric",
          month: "long",
          hour: "numeric",
          minute: "2-digit",
        });
    if (!rows.length)
      return [fact("No meeting is planned.", "திட்டமிட்ட கூட்டம் எதுவும் இல்லை.", "Your action rooms")];
    return rows.map((m) => {
      const people = (m.participants || []).map((p) => clip(p?.name, 40)).filter(Boolean),
        place = m.location ? clip(m.location, 60) : "";
      return fact(
        `${clip(m.title)}: ${at(m.startTime, "en-IN")}${place ? `, ${place}` : ""}. Taking part: ${people.join(", ") || "not recorded"}.`,
        `${clip(m.title)}: ${at(m.startTime, "ta-IN")}${place ? `, ${place}` : ""}. பங்கேற்பவர்கள்: ${people.join(", ") || "பதிவு இல்லை"}.`,
        "Your action rooms",
        day(m.startTime),
      );
    });
  },
  async market({ farm, product, question = "", district = askedDistrict(question).district, day: on }) {
    const named = product || (farm?.cropType && saleName(farm.cropType));
    return named ? productPrices(named, farm?.district, district, on) : [];
  },
  async suitability({ farm, product, question = "" }) {
    const sowingMonth = askedMonth(question) || month(),
      [wet, dry] = await Promise.all(
        [true, false].map((irrigated) => suitability(farm, { sowingMonth, irrigated })),
      );
    if (wet.status !== "available" || dry.status !== "available") throw new Error("unavailable");
    const own = wet.crops.find((c) => c.key === normalizeCrop(farm.cropType)),
      shown = product ? [own].filter(Boolean) : [...wet.crops.slice(0, 3), ...(own ? [own] : [])],
      at = new Date(Date.UTC(2026, sowingMonth - 1, 1)),
      name = (locale) => at.toLocaleString(locale, { month: "long", timeZone: "UTC" });
    return [...new Set(shown)].map((c) => {
      const cause = {
          temperature: ["temperature", "வெப்பநிலை"],
          rainfall: ["rainfall", "மழை"],
          ph: ["soil pH", "மண் pH"],
        },
        limit = c.limiting.map((k) => cause[k]),
        soil =
          c.factors.ph.value == null
            ? [" Soil pH is not known.", " மண் pH தெரியாது."]
            : wet.soil_ph.basis === "modeled_estimate"
              ? [" Soil pH is a map estimate.", " மண் pH வரைபட மதிப்பீடு."]
              : ["", ""],
        result =
          c.verdict === "poor"
            ? [
                `a poor match, limited by ${limit.map((l) => l[0]).join(" and ")}`,
                `பொருத்தம் குறைவு; கட்டுப்படுத்துவது ${limit.map((l) => l[1]).join(", ")}`,
              ]
            : c.verdict === "conditional"
              ? [
                  `possible only if you can give about ${c.water.gap_mm} mm of water beyond average rain (${c.water.rain_mm} mm); on rain alone it scores ${c.rain_only_score} of 100`,
                  `சராசரி மழைக்கு (${c.water.rain_mm} மி.மீ.) மேல் சுமார் ${c.water.gap_mm} மி.மீ. நீர் தர முடிந்தால் மட்டுமே பொருந்தும்; மழையை மட்டும் நம்பினால் 100க்கு ${c.rain_only_score}`,
                ]
              : [`scores ${c.score} of 100`, `100க்கு ${c.score} மதிப்பெண்`];
      return fact(
        `${c.key}, sown in ${name("en-IN")}: ${result[0]}.${soil[0]} This compares climate and soil limits; it is not a yield forecast.`,
        `${c.tamil}, ${name("ta-IN")} விதைப்பு: ${result[1]}.${soil[1]} இது காலநிலை, மண் ஒப்பீடு மட்டுமே; விளைச்சல் கணிப்பு அல்ல.`,
        "FAO EcoCrop + NASA POWER",
        wet.reference.retrieved_on || null,
      );
    });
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

const guideNames = {
  "black gram": "blackgram",
  "green gram": "greengram",
  bhindi: "okra",
  "green chilli": "chilli",
  "red gram/arhar/tur": "redgram",
};
/** The name the crop guides use for a market product. */
const guideCrop = (product) => {
  const name = product.toLowerCase().replace(/\(.*$/, "").trim();
  return normalizeCrop(guideNames[name] || name);
};
module.exports = {
  tools,
  rankedPrices,
  fact,
  rupees,
  eventFact,
  eventNames,
  seasonsOf,
  plantingRecords,
  intelligence,
  fixed,
  guideCrop,
};
