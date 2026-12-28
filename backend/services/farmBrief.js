// The farmer's daily brief: every source answers within a short budget or is reported as still loading,
// and each finding states what was seen, on which date, and what to check in the field.
const { assessFarm } = require("./farmAssessment");
const { soilTests, TEST_VALID_DAYS } = require("./planning");
const { intelligence } = require("./intelligenceService");
const { refreshLatestImage } = require("./latestImage");
const { indianDate } = require("./localDates");
const { saleName, productName, districtName, officialDistrict } = require("./marketNames");
const { heavyRainReference } = require("./environmentalOutlook");
const finite = Number.isFinite;
const rainyDay = 2.5,
  hotDay = 40; // IMD: a rainy day has at least 2.5 mm; plains heat-wave screening starts at 40 °C.
const greenBands = [
  [0.6, "dense"],
  [0.4, "moderate"],
  [0.2, "sparse"],
  [-1, "bare"],
];

// Failed or empty lookups are remembered for a minute, so polling never repeats a provider call that just failed.
// Being asked to slow down is not an answer: those are tried again after the 13 seconds the soil service requires.
const recent = new Map(),
  limited = (reason) => /rate limit/i.test(reason || "");
function progressive(budget, pending, request = intelligence, memory = recent) {
  return (path, body) => {
    const key = path + JSON.stringify(body ?? null);
    let entry = memory.get(key);
    if (!entry || (entry.done && Date.now() - entry.done > (entry.ok ? 0 : entry.limited ? 14000 : 60000))) {
      entry = {};
      const current = entry;
      entry.work = request(path, body)
        .then(
          (value) => {
            current.ok = value.status === "available";
            current.limited = limited(value.reason);
            return value;
          },
          (error) => {
            current.limited = limited(error.message);
            throw error;
          },
        )
        .finally(() => {
          current.done = Date.now();
        });
      entry.work.catch(() => {});
      if (memory.size >= 500) memory.delete(memory.keys().next().value);
      memory.set(key, entry);
    }
    let timer;
    const waiting = new Promise((resolve) => {
      timer = setTimeout(() => {
        pending.add(path.split("?")[0].slice(1));
        resolve({ status: "pending", reason: "Still loading." });
      }, budget);
    });
    return Promise.race([entry.work, waiting]).finally(() => {
      clearTimeout(timer);
      if (entry.limited) pending.add(path.split("?")[0].slice(1));
    });
  };
}

const best = (groups) => (groups || []).flat();
/** Same variety and grade only: a different grade is a different product. */
function elsewhere(market, state, district) {
  const own = best(market.comparable_groups)[0];
  if (!own || state?.status !== "available") return null;
  const rows = (state.records || []).filter(
    (row) =>
      row.district.toLowerCase() !== districtName(district).toLowerCase() &&
      row.variety === own.variety &&
      row.grade === own.grade &&
      row.observed_date === market.report_date &&
      finite(row.modal_price),
  );
  if (!rows.length) return null;
  const top = rows.reduce((a, b) => (b.modal_price > a.modal_price ? b : a));
  return {
    market: top.market,
    district: officialDistrict(top.district),
    price: top.modal_price / 100,
    markets: rows.length,
  };
}

function briefItems(assessment, { state = null, test = null } = {}) {
  const { weather = {}, vegetation = {}, market = {}, soil = {} } = assessment.sources || {},
    items = [];
  const add = (code, category, tone, values, source, date) =>
    items.push({ code, category, tone, values, source, date: date || null });
  const days =
    weather.status === "available" && weather.forecast
      ? weather.forecast.time.map((date, i) => ({
          date,
          rain: weather.forecast.precipitation_sum[i],
          high: weather.forecast.temperature_2m_max?.[i] ?? null,
        }))
      : [];
  if (days.length) {
    const from = days[0].date,
      to = days.at(-1).date,
      wettest = days.reduce((a, b) => (b.rain > a.rain ? b : a)),
      hottest = days.reduce((a, b) => ((b.high ?? -99) > (a.high ?? -99) ? b : a));
    const need =
      assessment.crop_water?.status === "available" && assessment.crop_water.covered_days === 7
        ? assessment.crop_water.crop_et_mm
        : null;
    const next = days.find((day) => day.rain >= rainyDay);
    if (wettest.rain >= heavyRainReference)
      add(
        "heavy_rain",
        "weather",
        "act",
        { rain: wettest.rain, date: wettest.date },
        weather.source,
        weather.retrieved_at,
      );
    else if (next)
      add(
        "rain_coming",
        "water",
        "watch",
        { rain: next.rain, date: next.date, total: weather.rainfall_mm, need },
        weather.source,
        weather.retrieved_at,
      );
    if (!next)
      add(
        "dry_week",
        "water",
        "act",
        { total: weather.rainfall_mm, need, loss: weather.reference_et_mm, from, to },
        weather.source,
        weather.retrieved_at,
      );
    if (hottest.high >= hotDay)
      add(
        "hot_day",
        "weather",
        "act",
        { high: hottest.high, date: hottest.date },
        weather.source,
        weather.retrieved_at,
      );
  }
  const ndvi = vegetation.evidence?.ndvi,
    ndmi = vegetation.evidence?.ndmi;
  if (finite(ndvi?.value)) {
    const values = {
      value: ndvi.value,
      date: ndvi.date,
      age: ndvi.age_days,
      band: greenBands.find(([floor]) => ndvi.value >= floor)[1],
      clear: Math.round(ndvi.coverage * 100),
      cloudy: vegetation.cloudy_since || 0,
    };
    // Several small steps the same way count as one change; a single step must be large by itself.
    const change =
        ndvi.run && Math.abs(ndvi.run.difference) >= Math.abs(ndvi.change?.difference || 0)
          ? ndvi.run
          : ndvi.change,
      harvest =
        change &&
        (assessment.lifecycle || [])
          .flatMap((season) => season.recent_records || [])
          .find((e) => e.kind === "harvest" && e.date >= change.previous_date && e.date <= ndvi.date),
      context = {
        images: change?.images || 2,
        stage: assessment.crop_development?.stage || null,
        harvested: harvest?.date || null,
      };
    if (ndvi.status === "stale")
      add("image_old", "vegetation", "watch", values, vegetation.source, ndvi.date);
    else if (change && change.difference <= -0.1)
      add(
        "greenness_fell",
        "vegetation",
        // A drop is expected after a harvest or while the crop ripens.
        context.harvested ? "info" : context.stage === "Late-season" ? "watch" : "act",
        { ...values, ...context, from: ndvi.value - change.difference, since: change.previous_date },
        vegetation.source,
        ndvi.date,
      );
    else if (change && change.difference >= 0.1)
      add(
        "greenness_rose",
        "vegetation",
        "ok",
        { ...values, ...context, from: ndvi.value - change.difference, since: change.previous_date },
        vegetation.source,
        ndvi.date,
      );
    else
      add(
        "greenness",
        "vegetation",
        values.band === "bare" || values.band === "sparse" ? "watch" : "ok",
        values,
        vegetation.source,
        ndvi.date,
      );
    if (ndmi?.status === "available" && ndmi.change?.difference <= -0.1)
      add(
        "leaf_moisture_fell",
        "vegetation",
        "act",
        {
          value: ndmi.value,
          from: ndmi.value - ndmi.change.difference,
          since: ndmi.change.previous_date,
          date: ndmi.date,
        },
        vegetation.source,
        ndmi.date,
      );
  } else if (vegetation.status === "unavailable")
    add("image_missing", "vegetation", "info", {}, vegetation.source);
  const stage = assessment.crop_development;
  if (stage?.stage)
    add(
      "crop_stage",
      "crop",
      "info",
      {
        stage: stage.stage,
        day: stage.days_after_planting,
        until: stage.stage_end,
        planted: stage.planting_date,
      },
      "Your planting date",
      stage.planting_date,
    );
  else if (!assessment.uncertainty?.crop_context_withheld)
    add(
      "planting_missing",
      "crop",
      "info",
      // A diary date is known; only the length of each stage still has to be confirmed.
      {
        planted:
          (assessment.lifecycle || []).find((s) => s.status === "open" && s.planted_on)?.planted_on || null,
      },
      "Your farm record",
    );
  // The field says rice; the price is for the unmilled grain it sells.
  const paddy = saleName(assessment.farm?.crop) !== productName(assessment.farm?.crop);
  const prices = best(market.comparable_groups);
  if (prices.length) {
    const top = prices.reduce((a, b) => (b.modal_price_per_kg > a.modal_price_per_kg ? b : a));
    add(
      "market_price",
      "market",
      "info",
      {
        paddy,
        price: top.modal_price_per_kg,
        low: Math.min(...prices.map((r) => r.min_price_per_kg)),
        high: Math.max(...prices.map((r) => r.max_price_per_kg)),
        market: top.market,
        variety: top.variety,
        grade: top.grade,
        markets: new Set(prices.map((r) => r.market)).size,
        date: market.report_date,
        age: market.age_days,
        elsewhere: elsewhere(market, state, assessment.farm?.district || ""),
      },
      market.source,
      market.report_date,
    );
  } else if (market.status === "unavailable") {
    const latest = (state?.records || [])
      .filter((row) => finite(row.modal_price))
      .sort((a, b) => b.observed_date.localeCompare(a.observed_date))[0];
    add(
      "market_missing",
      "market",
      "info",
      {
        paddy,
        crop: assessment.farm?.crop || "",
        other: latest
          ? {
              market: latest.market,
              district: officialDistrict(latest.district),
              price: latest.modal_price / 100,
              date: latest.observed_date,
              variety: latest.variety,
            }
          : null,
      },
      market.source,
      latest?.observed_date,
    );
  }
  const ph = soil.properties?.find((row) => row.property === "phh2o" && finite(row.mean));
  // A laboratory result for this field outranks a 250 m map estimate.
  if (test)
    add(
      "soil_test",
      "soil",
      "info",
      { ph: test.ph, laboratory: test.laboratory || null },
      null,
      test.sampleDate,
    );
  else if (ph)
    add(
      "soil_estimate",
      "soil",
      "info",
      { ph: ph.mean, low: ph["Q0.05"], high: ph["Q0.95"], texture: soil.texture?.class || null },
      soil.source,
      soil.retrieved_at,
    );
  else if (soil.status === "unavailable") add("soil_missing", "soil", "info", {}, soil.source);
  const rank = { act: 0, watch: 1, ok: 2, info: 3 };
  return items.sort((a, b) => rank[a.tone] - rank[b.tone]);
}

async function farmBrief(
  farm,
  {
    budget = 700,
    request = intelligence,
    look = refreshLatestImage,
    assess = assessFarm,
    memory = recent,
    tests = soilTests,
  } = {},
) {
  // Plain records carry only _id; saved images are looked up by id.
  if (!farm.id && farm._id) farm = { ...farm, id: String(farm._id) };
  const pending = new Set(),
    fetch = progressive(budget, pending, request, memory);
  const crop = farm.cropType?.trim();
  const [assessment, state] = await Promise.all([
    assess(farm, { intelligence: fetch }),
    crop
      ? fetch("/commodity?" + new URLSearchParams({ state: "Tamil Nadu", crop: saleName(crop) })).catch(
          () => null,
        )
      : null,
  ]);
  if (!assessment.sources) return { ...assessment, pending: [], items: [], days: [] };
  const seen = assessment.sources.vegetation?.latest_acquisition;
  const old = !seen || Date.parse(indianDate()) - Date.parse(seen) > 4 * 86400000;
  if (old && look(farm)) pending.add("satellite");
  const forecast = assessment.sources.weather?.forecast;
  const test = (await tests(farm._id)).find(
    (row) => !row.voidedAt && finite(row.ph) && row.age_days <= TEST_VALID_DAYS,
  );
  return {
    ...assessment,
    pending: [...pending],
    items: briefItems(assessment, { state, test }).filter(
      (item) => !(item.code === "soil_missing" && pending.has("soil")),
    ),
    days: forecast
      ? forecast.time.map((date, i) => ({
          date,
          rain_mm: forecast.precipitation_sum[i],
          high_c: forecast.temperature_2m_max?.[i] ?? null,
          low_c: forecast.temperature_2m_min?.[i] ?? null,
          ...(!i && assessment.sources.weather.first_day_from ? { partial: true } : {}),
        }))
      : [],
  };
}
const working = ["queued", "observing", "planning"];
/** The saved field checks. Opening the dashboard prepares them once a day, after the evidence has arrived. */
async function todaysPlan(farm, { ready = false, prepare = false, now = new Date() } = {}) {
  let twin = await require("../models/FarmTwin").findById(farm._id).select("plan run recentRequests").lean();
  const key = "brief-" + indianDate(now),
    ran = twin?.run?.completedAt && indianDate(twin.run.completedAt) === indianDate(now);
  if (
    ready &&
    prepare &&
    !ran &&
    !twin?.recentRequests?.includes(key) &&
    !working.includes(twin?.run?.status)
  )
    twin = await require("./farmTwin").enqueue(farm._id, key, now);
  const { revision, publishedAt, actions } = twin?.plan || {};
  return {
    preparing: working.includes(twin?.run?.status),
    plan: revision
      ? {
          revision,
          publishedAt,
          reviewedAt: twin.run?.completedAt || publishedAt,
          actions: actions.map(({ id, category, title, suggestion, status, timing, evidence }) => ({
            id,
            category,
            title,
            suggestion,
            status,
            timing,
            source: evidence?.source,
            at: evidence?.timestamp,
          })),
        }
      : null,
  };
}
module.exports = { farmBrief, briefItems, progressive, todaysPlan };
