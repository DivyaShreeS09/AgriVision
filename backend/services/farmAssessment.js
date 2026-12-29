const { productName, saleName, districtName } = require("./marketNames");
const Observation = require("../models/Observation");
const Collection = require("../models/SatelliteCollection");
const { intelligence } = require("./intelligenceService");
const { summarizeVegetation } = require("./vegetationSeries");
const { satelliteEvidence } = require("./satelliteEvidence");
const { assessCropWater } = require("./cropIntelligence");
const CropProfile = require("../models/CropProfile");
const CommodityPrice = require("../models/CommodityPrice");
const { indianDate } = require("./localDates");
const { inside } = require("./geometry");
const { buildFindings } = require("./farmFindings");
const { soilTests, currentSoilTest } = require("./planning");

const finite = (value) => typeof value === "number" && Number.isFinite(value);

const round = (value) => Math.round(value * 100) / 100;

const { validDate } = require("./cropWater");

function consecutiveDates(dates, expectedLength) {
  return (
    Array.isArray(dates) &&
    dates.length === expectedLength &&
    dates.every(
      (date, index) =>
        validDate(date) && (index === 0 || Date.parse(date) - Date.parse(dates[index - 1]) === 86400000),
    )
  );
}

const unavailable = (reason) => ({
  status: "unavailable",
  reason,
});

function validTamilNaduPosition(position) {
  if (!Array.isArray(position) || position.length !== 2) return false;

  const [longitude, latitude] = position;

  return (
    finite(longitude) &&
    finite(latitude) &&
    longitude >= 76 &&
    longitude <= 81 &&
    latitude >= 8 &&
    latitude <= 14
  );
}

function validateFarm(farm) {
  const ring = farm.boundaries?.coordinates?.[0];

  if (!validTamilNaduPosition(farm.location?.coordinates))
    return "Farm coordinates are outside the supported Tamil Nadu region. Check coordinate order and redraw the boundary.";

  if (!Array.isArray(ring) || ring.length < 4 || !ring.every(validTamilNaduPosition))
    return "Farm boundary is missing or outside the supported region.";

  if (
    ring[0][0] !== ring.at(-1)[0] ||
    ring[0][1] !== ring.at(-1)[1] ||
    !inside(ring, farm.location.coordinates)
  )
    return "Farm boundary is missing or outside the supported region.";

  if (!["user_entered", "official_boundary"].includes(farm.districtSource) || !farm.district?.trim())
    return "Confirm the actual district of this farm.";
  if (process.env.TN_DISTRICT_BOUNDARIES) {
    try {
      if (require("./districtBoundaries").identify(farm).status === "conflict")
        return "Farm geometry conflicts with the configured official district boundary. Review the saved district and polygon.";
    } catch {
      return "Official district boundary integrity failed; geographic assessment withheld.";
    }
  }

  return null;
}

async function safe(task) {
  try {
    return await task();
  } catch (error) {
    return error?.name === "TimeoutError"
      ? { ...unavailable("The data provider timed out."), reason_code: "provider_timeout" }
      : unavailable("Source unavailable. Retry later.");
  }
}

function weatherAssessment(result, now = new Date()) {
  if (result.status !== "available") return result;

  const daily = result.data?.daily || {};
  const dates = daily.time || [];
  const rain = daily.precipitation_sum || [];
  const et = daily.et0_fao_evapotranspiration || [];

  const retrieved = Date.parse(result.retrieved_at);
  const fresh =
    result.period_kind === "forecast" &&
    result.calendar_timezone === "Asia/Kolkata" &&
    dates[0] === indianDate(now) &&
    Number.isFinite(retrieved) &&
    retrieved <= +now &&
    // The backup provider asks for longer reuse and says how long its answer stays valid.
    (+now - retrieved <= 30 * 60 * 1000 ||
      (result.backup === true &&
        +now <= Date.parse(result.valid_until) &&
        +now - retrieved <= 7 * 3600 * 1000));
  const modeledTime = result.data?.current?.time;
  const currentInstant =
    typeof modeledTime === "string"
      ? Date.parse(modeledTime + (result.calendar_timezone === "Asia/Kolkata" ? "+05:30" : "Z"))
      : NaN;
  const current =
    fresh &&
    result.period_kind === "forecast" &&
    Number.isFinite(currentInstant) &&
    currentInstant <= +now &&
    +now - currentInstant <= 3600000
      ? result.data.current
      : null;
  // The backup forecast has no reference water loss. It stays missing and is never estimated.
  const withoutET = result.backup === true && Array.isArray(et) && et.every((v) => v === null);
  const complete =
    fresh &&
    consecutiveDates(dates, 7) &&
    Array.isArray(rain) &&
    Array.isArray(et) &&
    rain.length === 7 &&
    et.length === 7 &&
    rain.every((v) => finite(v) && v >= 0) &&
    (withoutET || et.every((v) => finite(v) && v >= 0));

  const rainfall = complete ? round(rain.reduce((a, b) => a + b, 0)) : null;

  const referenceET = complete && !withoutET ? round(et.reduce((a, b) => a + b, 0)) : null;

  const lows = daily.temperature_2m_min;
  const highs = daily.temperature_2m_max;
  const temperaturesComplete =
    Array.isArray(lows) &&
    Array.isArray(highs) &&
    lows.length === 7 &&
    highs.length === 7 &&
    lows.every(
      (value, index) =>
        finite(value) && finite(highs[index]) && value >= -90 && highs[index] <= 65 && value <= highs[index],
    );

  return {
    status: complete ? "available" : "partial",
    reason: complete
      ? undefined
      : !fresh
        ? "Weather forecast is stale or outside the current Indian calendar."
        : "Incomplete or invalid seven-day weather series.",
    source: result.source,
    source_url: result.source_url,
    kind: result.kind,
    retrieved_at: result.retrieved_at,
    cache_hit: result.cache_hit,
    cache_age_seconds: result.cache_age_seconds,
    calendar_timezone: result.calendar_timezone,
    current,
    forecast: complete
      ? {
          time: dates,
          precipitation_sum: rain,
          et0_fao_evapotranspiration: et,
          ...(temperaturesComplete ? { temperature_2m_min: lows, temperature_2m_max: highs } : {}),
        }
      : null,
    period_start: dates[0] || null,
    period_end: dates.at(-1) || null,
    rainfall_mm: rainfall,
    reference_et_mm: referenceET,
    reference_balance_mm: referenceET === null ? null : round(rainfall - referenceET),
    ...(result.backup === true ? { backup: true, first_day_from: result.first_day_from || null } : {}),
    limitations: result.limitations,
  };
}

function soilAssessment(result) {
  if (!["available", "partial", "stale"].includes(result.status)) return result;

  return {
    status: result.status,
    source: result.source,
    source_url: result.source_url,
    kind: result.kind,
    retrieved_at: result.retrieved_at,
    cache_hit: result.cache_hit,
    cache_age_seconds: result.cache_age_seconds,
    cache_stale: result.cache_stale,
    provider_issue: result.provider_issue,
    resolution_m: result.resolution_m,
    properties: result.properties || [],
    texture: result.texture || null,
    limitations: result.limitations,
  };
}

async function vegetationAssessment(farmId) {
  const collection = await Collection.findOne({ farmId }).lean();
  const preferred = collection?.sensor || "sentinel-2";
  const rows = await Observation.find({ farmId }).sort({ acquiredAt: -1 }).limit(400).lean();
  const now = new Date();
  // Use whichever satellite saw the field most recently. Their values are never compared with each other.
  const sensors = [preferred, ...["sentinel-2", "landsat"].filter((sensor) => sensor !== preferred)];
  const assessed = sensors
    .map((sensor) =>
      assessVegetationRows(
        rows.filter((row) => row.sensor === sensor),
        sensor,
        now,
      ),
    )
    .sort((a, b) => (b.latest_acquisition || "").localeCompare(a.latest_acquisition || ""));
  const [best, other] = assessed;

  if (!best.latest_acquisition)
    return {
      ...unavailable(
        collection?.lastError
          ? "Satellite collection encountered a problem. Review its status."
          : collection?.enabled
            ? "Satellite collection has yet to save a scene."
            : "No clear satellite view of this field is saved yet.",
      ),
      source: best.source,
      sensor: best.sensor,
      collection_enabled: collection?.enabled === true,
    };
  const latest = best.evidence.ndvi.acquired_at || best.evidence.ndmi.acquired_at;
  return {
    ...best,
    cloudy_since: new Set(
      rows
        .filter((row) => +row.acquiredAt > Date.parse(latest) && !(row.validCoverage >= 0.5))
        .map((row) => row.acquiredAt.toISOString().slice(0, 10)),
    ).size,
    other_sensor: other.latest_acquisition
      ? { source: other.source, sensor: other.sensor, ndvi: other.evidence.ndvi }
      : null,
  };
}

function assessVegetationRows(rows, sensor = "sentinel-2", now = new Date()) {
  const eligible = rows.filter(
    (row) =>
      row.sensor === sensor &&
      row.acquiredAt &&
      Number.isFinite(Date.parse(row.acquiredAt)) &&
      Date.parse(row.acquiredAt) <= now.getTime(),
  );

  const { periods, series } = summarizeVegetation(eligible);
  const evidence = satelliteEvidence(eligible, sensor, now);

  const stale = [evidence.ndvi, evidence.ndmi].some((item) => item.status === "stale");

  const status = evidence.status === "unavailable" && stale ? "stale" : evidence.status;

  const latestDates = [evidence.ndvi.date, evidence.ndmi.date].filter(Boolean).sort();

  return {
    status,
    source: sensor === "landsat" ? "USGS Landsat 8/9" : "Copernicus Sentinel-2",
    sensor,
    kind: "satellite_observation",
    stored_observations: rows.length,
    latest_acquisition: latestDates.at(-1) || null,
    evidence,
    periods,
    series,
    reason:
      status === "stale"
        ? "New satellite observations needed"
        : status !== "unavailable"
          ? undefined
          : "No comparable vegetation observation with sufficient valid coverage.",
    limitations: "Vegetation indices are not direct disease or nutrient measurements.",
  };
}

function marketAssessment(result, now = new Date(), scope = null) {
  if (result.status !== "available") return result;

  if (result.unit !== "INR/quintal") return unavailable("Unverified commodity price unit.");

  const today = indianDate(now);

  const normalizeLabel = (value) =>
    String(value ?? "")
      .normalize("NFKC")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
  const rows = (Array.isArray(result.records) ? result.records : []).filter(
    (row) =>
      row &&
      (!scope ||
        (normalizeLabel(row.state) === "tamil nadu" &&
          normalizeLabel(districtName(row.district)) === normalizeLabel(districtName(scope.district)) &&
          normalizeLabel(productName(row.commodity)) === normalizeLabel(saleName(scope.crop)))) &&
      validDate(row.observed_date) &&
      row.observed_date <= today &&
      finite(row.min_price) &&
      finite(row.modal_price) &&
      finite(row.max_price) &&
      row.min_price >= 0 &&
      row.min_price <= row.modal_price &&
      row.modal_price <= row.max_price,
  );

  if (!rows.length)
    return {
      ...unavailable("No valid reported market prices."),
      source: result.source,
      reason_code: "no_matching_prices",
    };

  const latest = rows
    .map((r) => r.observed_date)
    .sort()
    .at(-1);
  const ageDays = Math.floor((Date.parse(today) - Date.parse(latest)) / 86400000);

  const current = rows.filter((r) => r.observed_date === latest);

  const groups = new Map();

  for (const row of current) {
    const key = JSON.stringify([row.variety, row.grade]);

    if (!groups.has(key)) groups.set(key, []);

    groups.get(key).push({
      market: row.market,
      district: row.district,
      variety: row.variety,
      grade: row.grade,
      modal_price_per_kg: round(row.modal_price / 100),
      min_price_per_kg: round(row.min_price / 100),
      max_price_per_kg: round(row.max_price / 100),
    });
  }

  return {
    status: ageDays <= 7 ? "available" : "stale",
    source: result.source,
    source_url: result.source_url,
    kind: result.kind,
    provider_retrieved_at: result.provider_retrieved_at,
    retrieved_at: result.retrieved_at,
    cache_hit: result.cache_hit,
    cache_age_seconds: result.cache_age_seconds,
    coverage: result.coverage,
    report_date: latest,
    age_days: ageDays,
    unit: "INR/kg",
    comparable_groups: [...groups.values()].map((group) =>
      group.sort((a, b) => b.modal_price_per_kg - a.modal_price_per_kg).slice(0, 10),
    ),
    incomplete_coverage: Boolean(result.truncated || result.next_offset),
    limitations:
      "Reported wholesale prices, not guaranteed offers. Transport, fees and demand are not included.",
  };
}

async function savedMarketEvidence({ district, crop }, now) {
  if (CommodityPrice.db.readyState !== 1) return null;
  const today = indianDate(now);
  const cutoff = new Date(Date.parse(today) - 30 * 86400000).toISOString().slice(0, 10);
  const records = await CommodityPrice.find({
    state: "Tamil Nadu",
    district: { $in: [district, districtName(district)] },
    commodity: { $in: saleName(crop) === productName(crop) ? [crop, productName(crop)] : [saleName(crop)] },
    observed_date: { $gte: cutoff, $lte: today },
  })
    .sort({ observed_date: -1, _id: 1 })
    .limit(51)
    .maxTimeMS(1500)
    .lean();
  if (!records.length) return null;
  return {
    status: "available",
    unit: "INR/quintal",
    source: "Saved reported wholesale prices",
    records: records.slice(0, 50),
    truncated: records.length > 50,
  };
}

async function marketWithFallback(request, query, scope, now, loadSaved) {
  const live = await safe(async () => marketAssessment(await request("/commodity?" + query), now, scope));
  if (live.status === "available") return live;
  const saved = await safe(async () => {
    const evidence = await loadSaved(scope, now);
    return evidence
      ? marketAssessment(evidence, now, scope)
      : unavailable("No matching prices have been stored.");
  });
  if (!saved.report_date || (live.report_date && live.report_date >= saved.report_date)) return live;
  return {
    ...saved,
    mode: "saved",
    provider_issue: live.reason_code,
    coverage: live.coverage,
    reason: "Showing saved market reports because no newer matching reports were available.",
  };
}

async function assessFarm(farm, dependencies = {}) {
  const request = dependencies.intelligence || intelligence;
  const readVegetation = dependencies.vegetationAssessment || vegetationAssessment;
  const loadProfile = dependencies.loadProfile || ((id) => CropProfile.findOne({ farmId: id }).lean());

  const loadTests = dependencies.soilTests || soilTests;

  const error = validateFarm(farm);

  if (error) return unavailable(error);

  const [longitude, latitude] = farm.location.coordinates;
  const coords = { longitude, latitude };

  const crop = farm.cropType?.trim();
  const startedAt = dependencies.now || new Date();
  const query = new URLSearchParams({
    state: "Tamil Nadu",
    district: districtName(farm.district),
    check_coverage: "true",
    ...(crop ? { crop: saleName(crop) } : {}),
  });
  const measure = async (name, task) => {
    const start = performance.now();
    const result = await safe(task);
    return { ...result, source: result.source || name, elapsed_ms: Math.round(performance.now() - start) };
  };

  const [rawWeather, soil, vegetation, market, yieldDomain, profile, tests] = await Promise.all([
    measure("Weather forecast", () => request("/weather", coords)),
    measure("ISRIC SoilGrids 2.0", async () => soilAssessment(await request("/soil", coords))),
    measure("Stored satellite observations", () => readVegetation(farm.id)),
    crop
      ? measure("AGMARKNET", () =>
          marketWithFallback(
            request,
            query,
            { district: farm.district, crop },
            startedAt,
            dependencies.loadSavedMarket || savedMarketEvidence,
          ),
        )
      : Promise.resolve(unavailable("Specify the farm crop.")),
    safe(() => request("/yield-domain")),
    farm._id ? safe(() => loadProfile(farm._id)) : null,
    farm._id ? safe(() => loadTests(farm._id)) : null,
  ]);

  // A provider can timestamp its response after this assessment request started.
  const now = dependencies.now || new Date();
  const weather = { ...weatherAssessment(rawWeather, now), elapsed_ms: rawWeather.elapsed_ms };
  let cropWater = await safe(() =>
    assessCropWater(farm, {
      loadProfile: async () => (profile?.plantingDate ? profile : null),
      fetchWeather: async () => (weather.status === "available" ? rawWeather : weather),
    }),
  );
  const { normalizeCrop, cropStageWindow } = require("./cropWater");
  const profileMatches =
    profile?.plantingDate &&
    validDate(profile.plantingDate) &&
    normalizeCrop(profile.crop) === normalizeCrop(crop);
  const stage = profileMatches
    ? cropStageWindow(profile.plantingDate, profile.stageDurations, indianDate(now))
    : null;
  let cropDevelopment = profileMatches
    ? {
        planting_date: profile.plantingDate,
        variety: profile.variety || null,
        profile_updated_at: profile.updatedAt || null,
        stage: null,
        ...stage,
      }
    : null;
  const normalized = (value) =>
    String(value ?? "")
      .trim()
      .toLowerCase();
  const referenceSeasons = (Array.isArray(yieldDomain.combinations) ? yieldDomain.combinations : [])
    .filter(
      (row) =>
        normalized(row.state) === "tamil nadu" &&
        normalized(row.district) === normalized(farm.district) &&
        normalizeCrop(row.crop) === normalizeCrop(crop),
    )
    .map((row) => row.season);
  const sources = { weather, soil, vegetation, market };

  const available = Object.values(sources).filter((source) => source.status === "available").length;

  const partial = Object.values(sources).some((source) => source.status === "partial");
  const lifecycle = [];
  if (dependencies.lifecycle || (farm._id && require("mongoose").connection.readyState === 1)) {
    const seasons =
      dependencies.lifecycle ||
      (await require("../models/FarmSeason")
        .find({ farmId: farm._id })
        .select("-events.photo")
        .sort({ startDate: -1, _id: -1 })
        .limit(5)
        .lean());
    for (const season of seasons)
      lifecycle.push({
        season_id: String(season._id),
        plot_id: season.plotId ? String(season.plotId) : null,
        name: season.name,
        start_date: season.startDate,
        end_date: season.endDate || null,
        status: season.status,
        crops: season.crops,
        mode: season.mode,
        updated_at: season.updatedAt,
        planted_on:
          season.events
            .filter((e) => !e.voidedAt && ["planting", "transplanting"].includes(e.kind))
            .map((e) => e.date)
            .sort()
            .at(-1) ||
          season.crops.find((c) => c.plantingDate)?.plantingDate ||
          null,
        summary: require("./farmLedger").summary(season),
        recent_records: season.events
          .filter((e) => !e.voidedAt)
          .slice(-10)
          .map((e) => ({
            event_id: String(e._id),
            kind: e.kind,
            date: e.date,
            note: e.note,
            recorded_at: e.recordedAt,
            quantity: e.quantity,
            unit: e.unit,
          })),
      });
  }
  const diaryFindings = lifecycle
    .filter((s) => s.status === "open" && s.start_date <= indianDate(now))
    .flatMap((s) => {
      const irrigation = s.recent_records
        .filter(
          (e) =>
            e.kind === "irrigation" &&
            e.date <= indianDate(now) &&
            +now - Date.parse(e.date + "T00:00:00+05:30") <= 7 * 86400000,
        )
        .at(-1);
      return irrigation
        ? [
            {
              category: "water",
              title: "Review recorded irrigation alongside modeled water balance",
              explanation:
                "A farmer irrigation record is available. Its volume does not establish root-zone water availability or replace a field moisture check.",
              evidence: {
                source: "Farmer-entered season diary",
                timestamp: new Date(irrigation.date + "T00:00:00+05:30").toISOString(),
                recorded_at: irrigation.recorded_at,
                observation_date: irrigation.date,
                season_id: s.season_id,
                plot_id: s.plot_id,
                event_id: irrigation.event_id,
                quantity: irrigation.quantity,
                unit: irrigation.unit,
              },
            },
          ]
        : [];
    });
  const conflicts = [];
  const wholeFieldSeasons = lifecycle.filter(
    (s) => !s.plot_id && s.status === "open" && s.start_date <= indianDate(now),
  );
  const cropConflict = wholeFieldSeasons.some(
    (s) => !s.crops.some((c) => normalizeCrop(c.crop) === normalizeCrop(crop)),
  );
  if (cropConflict) {
    conflicts.push({
      code: "registered_crop_differs_from_active_season",
      source: "Farmer-entered crop and season records",
      timestamp: now.toISOString(),
      explanation:
        "Confirm the registered crop and close outdated seasons before using crop-specific water or growth estimates.",
    });
    cropWater = unavailable(
      "Conflicting crop records; confirm the active crop before interpreting water balance.",
    );
    cropDevelopment = null;
  }
  const fieldSensors =
    farm._id &&
    require("mongoose").connection.readyState === 1 &&
    !dependencies.lifecycle?.some((s) => s.plotId)
      ? await require("./sensorEvidence")
          .recentSensorEvidence(farm._id, now)
          .catch(() => ({
            status: "unavailable",
            readings: [],
            reason: "Sensor records temporarily unavailable",
          }))
      : {
          status: "unavailable",
          readings: [],
          reason: "No verified plot assignment for field-level devices",
        };
  if (weather.status === "available" && weather.forecast?.temperature_2m_min && !weather.first_day_from) {
    const lo = weather.forecast.temperature_2m_min[0],
      hi = weather.forecast.temperature_2m_max[0];
    const measured = fieldSensors.readings.find(
      (r) =>
        r.quantity === "temperature" &&
        r.unit === "degC" &&
        indianDate(new Date(r.observedAt)) === indianDate(now),
    );
    if (measured && (measured.value < lo || measured.value > hi))
      conflicts.push({
        code: "point_temperature_outside_modeled_daily_range",
        source: "Authenticated owner device and modeled weather forecast",
        timestamp: measured.observedAt,
        explanation:
          "A point reading differs from the modeled daily range. Check calibration, instrument height, time and spatial representativeness; this is not a crop diagnosis.",
        observed: measured.value,
        modeled_min: lo,
        modeled_max: hi,
        unit: "degC",
      });
  }

  const radarObservations =
    farm._id && require("mongoose").connection.readyState === 1
      ? await require("./radarProducts")
          .list(farm)
          .catch(() => [])
      : [];
  return {
    radar_observations: radarObservations,
    status: conflicts.length
      ? "partial"
      : available === 4
        ? "available"
        : available || partial
          ? "partial"
          : "unavailable",
    generated_at: now.toISOString(),
    farm: {
      name: farm.farmName,
      crop,
      district: farm.district,
      area_hectares: farm.areaSource === "boundary_geodesic_estimate" && finite(farm.area) ? farm.area : null,
      district_verification:
        farm.districtSource === "official_boundary" ? "official_boundary" : "user_reported",
    },
    sources,
    crop_development: cropDevelopment,
    crop_water: cropWater,
    findings: [
      ...buildFindings(
        weather,
        soil,
        vegetation,
        market,
        cropWater,
        cropDevelopment,
        Array.isArray(tests) ? currentSoilTest(tests)?.ph : null,
      ),
      ...diaryFindings,
    ],
    lifecycle,
    field_sensors: fieldSensors,
    uncertainty: {
      missing_sources: Object.entries(sources)
        .filter(([, v]) => v.status !== "available")
        .map(([key, v]) => ({ source: key, status: v.status, reason: v.reason || null })),
      conflicts,
      crop_context_withheld: cropConflict,
      limits: [
        "No arbitrary composite health score or confidence percentage",
        "Point sensors and gridded soil/weather estimates are not interchangeable",
        "Farmer actions and before/after changes do not establish causal efficacy",
      ],
    },
    yield_model: {
      status: "unavailable",
      historical_prediction_year: yieldDomain.prediction_year || null,
      historical_reference_available: referenceSeasons.length > 0,
      historical_seasons: [...new Set(referenceSeasons)],
      source: yieldDomain.source || null,
      reason:
        "Current-season yield predictions require a modern validated model. Historical estimates are not current predictions.",
    },
    limitations: [
      "Regional screening does not replace field inspection.",
      "No direct disease diagnosis or guaranteed market outcome.",
      "District is user-reported, not independently geocoded.",
    ],
  };
}

module.exports = {
  assessFarm,
  validateFarm,
  weatherAssessment,
  marketAssessment,
  vegetationAssessment,
  assessVegetationRows,
  buildFindings,
};
