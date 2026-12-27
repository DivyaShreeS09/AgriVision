const { createHash } = require("node:crypto");
const Twin = require("../models/FarmTwin");
const { validDate } = require("./cropWater");
const { indianDate } = require("./localDates");
const { heavyRainReference } = require("./environmentalOutlook");

const eventDelay = 5 * 60 * 1000;
const evidenceVersion = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const due = (now) => new Date(+now + eventDelay);
const signalKinds = ["weather", "water", "market"];
const day = 86400000;

function eventUpdate(kind, version, observedAt, now) {
  return {
    $set: { ["evidenceEvents." + kind]: { version, observedAt, recordedAt: now } },
    $inc: { evidenceVersion: 1 },
    $min: { eventDueAt: due(now) },
  };
}

async function recordEvent(farmId, kind, value, observedAt, now = new Date()) {
  if (!["satellite", "planting", "diary", "sensor"].includes(kind))
    throw new Error("Unsupported evidence event");
  if (!Number.isFinite(+observedAt) || +observedAt > +now) return;
  const version = evidenceVersion(value);
  const field = "evidenceEvents." + kind;
  return Twin.updateOne(
    {
      _id: farmId,
      [field + ".version"]: { $ne: version },
      $or: [
        { [field + ".observedAt"]: { $exists: false } },
        { [field + ".observedAt"]: { $lte: observedAt } },
      ],
    },
    eventUpdate(kind, version, observedAt, now),
  );
}

async function recordRainfall(farmId, result, now = new Date()) {
  if (result?.status !== "available" || result.model !== "ERA5" || !validDate(result.end_date)) return;
  const observedAt = new Date(result.end_date + "T00:00:00Z");
  if (+observedAt > +now) return;
  const window = result.windows?.find(
    (row) => row.months === 3 && row.status === "available" && row.reference_samples === 30,
  );
  if (
    !window ||
    !validDate(window.start_date) ||
    window.start_date > result.end_date ||
    !Number.isFinite(window.median_difference_mm) ||
    !Number.isFinite(window.percentile) ||
    window.percentile < 0 ||
    window.percentile > 100
  )
    return;
  const rainfall = {
    source: "Open-Meteo / ECMWF ERA5 reanalysis",
    kind: "external_modeled_archive",
    calendarTimezone: "UTC",
    start: window.start_date,
    end: result.end_date,
    percentile: window.percentile,
    differenceMm: window.median_difference_mm,
    referenceSamples: 30,
    retrievedAt: result.recent_provenance?.retrieved_at || null,
    recordedAt: now,
  };
  const version = evidenceVersion([rainfall.start, rainfall.end, rainfall.percentile, rainfall.differenceMm]);
  const field = "evidenceEvents.rainfall";
  const update = eventUpdate("rainfall", version, observedAt, now);
  update.$set.rainfall = rainfall;
  return Twin.updateOne(
    {
      _id: farmId,
      [field + ".version"]: { $ne: version },
      $or: [
        { [field + ".observedAt"]: { $exists: false } },
        { [field + ".observedAt"]: { $lte: observedAt } },
      ],
    },
    update,
  );
}

function summarizeSignals({ weather, market, cropWater }, now) {
  const signals = {};
  const today = indianDate(now);
  if (
    weather?.status === "available" &&
    // Two providers differ by model, so a switch between them is not a change in the weather.
    !weather.backup &&
    weather.forecast?.time?.[0] === today &&
    +now - Date.parse(weather.retrieved_at) >= 0 &&
    +now - Date.parse(weather.retrieved_at) <= 1800000
  ) {
    const daily = weather.forecast;
    signals.weather = {
      source: weather.source,
      at: weather.retrieved_at,
      status: "available",
      rows: daily.time.map((date, i) => [
        date,
        daily.precipitation_sum[i],
        daily.temperature_2m_max?.[i] ?? null,
      ]),
    };
  }
  if (
    cropWater?.status === "available" &&
    cropWater.period_start === today &&
    signals.weather &&
    Number.isFinite(cropWater.rainfall_minus_crop_et_mm)
  ) {
    signals.water = {
      source: cropWater.source,
      at: signals.weather.at,
      status: "available",
      end: cropWater.period_end,
      start: cropWater.period_start,
      balance: cropWater.rainfall_minus_crop_et_mm,
    };
  }
  if (
    market?.status === "available" &&
    market.unit === "INR/kg" &&
    validDate(market.report_date) &&
    market.report_date <= today &&
    Date.parse(today) - Date.parse(market.report_date) <= 7 * 86400000
  ) {
    const prices = {};
    for (const row of (market.comparable_groups || []).slice(0, 5).flat().slice(0, 40)) {
      if (
        ![row.market, row.district, row.variety, row.grade].every(
          (value) => typeof value === "string" && value.trim(),
        ) ||
        !Number.isFinite(row.modal_price_per_kg) ||
        row.modal_price_per_kg <= 0
      )
        continue;
      prices[JSON.stringify([row.district, row.market, row.variety, row.grade])] = row.modal_price_per_kg;
    }
    if (Object.keys(prices).length)
      signals.market = { source: market.source, at: market.report_date, status: "available", prices };
  }
  return signals;
}

// Operational change gates for review, independent of agronomic risk thresholds.
function meaningful(kind, previous, current) {
  if (!previous || previous.status !== current.status) return true;
  if (current.status !== "available") return false;
  if (kind === "weather") {
    const dates = new Map(previous.rows.map((row) => [row[0], row]));
    const overlap = current.rows.filter((row) => dates.has(row[0]));
    return (
      !overlap.length ||
      Math.abs(overlap.reduce((sum, [date, rain]) => sum + rain - dates.get(date)[1], 0)) >= 10 ||
      overlap.some(
        ([date, rain, high]) =>
          Math.abs(rain - dates.get(date)[1]) >= 10 ||
          rain >= heavyRainReference !== dates.get(date)[1] >= heavyRainReference ||
          (Number.isFinite(high) &&
            Number.isFinite(dates.get(date)[2]) &&
            Math.abs(high - dates.get(date)[2]) >= 2),
      )
    );
  }
  if (kind === "water") {
    if (previous.start !== current.start || previous.end !== current.end)
      return previous.balance < 0 !== current.balance < 0;
    return Math.abs(previous.balance - current.balance) >= 10 || previous.balance < 0 !== current.balance < 0;
  }
  return Object.entries(current.prices).some(
    ([key, price]) =>
      !(key in previous.prices) ||
      Math.abs(price - previous.prices[key]) >= Math.max(1, previous.prices[key] * 0.1),
  );
}

function expiredSignal(kind, signal, now) {
  if (!signal || signal.status !== "available") return false;
  if (signal.expiresAt) return +new Date(signal.expiresAt) <= +now;
  const today = indianDate(now);
  if (kind === "weather") return (signal.lastPeriodStart || signal.rows[0][0]) < today;
  if (kind === "water") return (signal.lastPeriodStart || signal.start) < today;
  return Date.parse(today) - Date.parse(signal.lastSeenAt || signal.at) > 7 * 86400000;
}

function signalExpiry(kind, signal) {
  const localStart = (date) => Date.parse(date + "T00:00:00+05:30");
  if (kind === "market") return new Date(localStart(signal.at) + 8 * day);
  const dayEnd = localStart(signal.rows?.[0]?.[0] || signal.start) + day;
  return new Date(Math.min(dayEnd, Date.parse(signal.at) + 1800000));
}

async function expireStoredSignals(now = new Date()) {
  const dueSignals = signalKinds.map((kind) => ({ ["signals." + kind + ".expiresAt"]: { $lte: now } }));
  const twin = await Twin.findOne({ monitoring: true, $or: dueSignals }).select("signals").lean();
  if (!twin) return;
  for (const kind of signalKinds) {
    const old = twin.signals?.[kind];
    if (!old?.expiresAt || !expiredSignal(kind, old, now)) continue;
    const stale = { status: "stale", at: now.toISOString(), source: old.source };
    const field = "signals." + kind;
    const update = eventUpdate(kind, evidenceVersion(stale), now, now);
    update.$set[field] = stale;
    await Twin.updateOne({ _id: twin._id, monitoring: true, [field]: old }, update);
  }
}

async function recordSignals(farmId, result, now = new Date(), { enqueue = true } = {}) {
  const twin = await Twin.findOne({ _id: farmId, monitoring: true }).select("signals").lean();
  if (!twin) return;
  const signals = summarizeSignals(result, now);
  for (const kind of signalKinds) {
    const previous = twin.signals?.[kind];
    if (!enqueue && !signals[kind]) continue;
    const explicitlyStale =
      kind === "weather" &&
      result.weather?.reason === "Weather forecast is stale or outside the current Indian calendar." &&
      previous?.status === "available" &&
      +now - Date.parse(previous.lastSeenAt || previous.at) > 1800000;
    const next =
      signals[kind] ||
      (explicitlyStale || expiredSignal(kind, previous, now)
        ? { status: "stale", at: now.toISOString(), source: previous.source }
        : null);
    if (
      !next ||
      (previous?.status === "available" &&
        next.status === "available" &&
        next.at < (previous.lastSeenAt || previous.at))
    )
      continue;
    const field = "signals." + kind;
    const changed = meaningful(kind, previous, next);
    const update =
      changed && enqueue ? eventUpdate(kind, evidenceVersion(next), new Date(next.at), now) : { $set: {} };
    // Keep the last material baseline; still advance freshness metadata for small updates.
    const lastPeriodStart = next.rows?.[0]?.[0] || next.start;
    const expiry = next.status === "available" ? { expiresAt: signalExpiry(kind, next) } : {};
    update.$set[field] = changed
      ? { ...next, ...expiry }
      : { ...previous, lastSeenAt: next.at, lastPeriodStart, ...expiry };
    await Twin.updateOne({ _id: farmId, monitoring: true, [field]: previous || null }, update);
  }
}

module.exports = {
  eventDelay,
  eventUpdate,
  recordEvent,
  recordRainfall,
  recordSignals,
  expireStoredSignals,
};
