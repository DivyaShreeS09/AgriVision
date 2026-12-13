const Observation = require("../models/Observation");
const Collection = require("../models/SatelliteCollection");
const { intelligence } = require("./intelligenceService");
const { summarizeVegetation } = require("./vegetationSeries");
const { satelliteEvidence } = require("./satelliteEvidence");
const { assessCropWater } = require("./cropIntelligence");
const CropProfile = require("../models/CropProfile");
const CommodityPrice = require("../models/CommodityPrice");
const {indianDate} = require("./localDates");
const {inside} = require("./geometry");

const finite = value =>
  typeof value === "number" && Number.isFinite(value);

const round = value => Math.round(value * 100) / 100;

const {validDate} = require("./cropWater");

function consecutiveDates(dates, expectedLength) {
  return Array.isArray(dates) &&
    dates.length === expectedLength &&
    dates.every((date,index) =>
      validDate(date) &&
      (index === 0 ||
       Date.parse(date)-Date.parse(dates[index-1]) === 86400000)
    );
}


const unavailable = reason => ({
  status: "unavailable",
  reason
});

function validTamilNaduPosition(position) {
  if (!Array.isArray(position) || position.length !== 2)
    return false;

  const [longitude, latitude] = position;

  return finite(longitude) && finite(latitude)
    && longitude >= 76 && longitude <= 81
    && latitude >= 8 && latitude <= 14;
}

function validateFarm(farm) {
  const ring = farm.boundaries?.coordinates?.[0];

  if (!validTamilNaduPosition(farm.location?.coordinates))
    return "Farm coordinates are outside the supported Tamil Nadu region. Check coordinate order and redraw the boundary.";

  if (!Array.isArray(ring) || ring.length < 4 ||
      !ring.every(validTamilNaduPosition))
    return "Farm boundary is missing or outside the supported region.";

  if (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1] ||
      !inside(ring,farm.location.coordinates))
    return "Farm boundary is missing or outside the supported region.";

  if (farm.districtSource !== "user_entered" ||
      !farm.district?.trim())
    return "Confirm the actual district of this farm.";

  return null;
}

async function safe(task) {
  try {
    return await task();
  } catch(error) {
    return error?.name==="TimeoutError"
      ? {...unavailable("The data provider timed out."),reason_code:"provider_timeout"}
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
  const fresh = result.period_kind === "forecast" &&
    result.calendar_timezone === "Asia/Kolkata" &&
    dates[0] === indianDate(now) && Number.isFinite(retrieved) &&
    retrieved <= +now && +now - retrieved <= 30 * 60 * 1000;
  const modeledTime = result.data?.current?.time;
  const currentInstant = typeof modeledTime==="string"
    ? Date.parse(modeledTime+(result.calendar_timezone==="Asia/Kolkata" ? "+05:30" : "Z"))
    : NaN;
  const current = fresh && result.period_kind==="forecast" &&
    Number.isFinite(currentInstant) && currentInstant <= +now && +now-currentInstant <= 3600000
    ? result.data.current : null;
  const complete = fresh && consecutiveDates(dates,7) &&
    Array.isArray(rain) && Array.isArray(et) &&
    rain.length === 7 && et.length === 7 &&
    rain.every(v => finite(v) && v >= 0) &&
    et.every(v => finite(v) && v >= 0);

  const rainfall = complete
    ? round(rain.reduce((a,b) => a+b, 0)) : null;

  const referenceET = complete
    ? round(et.reduce((a,b) => a+b, 0)) : null;

  const lows = daily.temperature_2m_min;
  const highs = daily.temperature_2m_max;
  const temperaturesComplete = Array.isArray(lows) && Array.isArray(highs) &&
    lows.length === 7 && highs.length === 7 &&
    lows.every((value,index)=>finite(value)&&finite(highs[index])&&value>=-90&&highs[index]<=65&&value<=highs[index]);

  return {
    status: complete ? "available" : "partial",
    reason: complete ? undefined :
      !fresh ? "Weather forecast is stale or outside the current Indian calendar." :
      "Incomplete or invalid seven-day weather series.",
    source: result.source,
    source_url: result.source_url,
    kind: result.kind,
    retrieved_at: result.retrieved_at,
    cache_hit: result.cache_hit,
    cache_age_seconds: result.cache_age_seconds,
    calendar_timezone: result.calendar_timezone,
    current,
    forecast: complete ? {
      time:dates,precipitation_sum:rain,et0_fao_evapotranspiration:et,
      ...(temperaturesComplete?{temperature_2m_min:lows,temperature_2m_max:highs}:{})
    } : null,
    period_start: dates[0] || null,
    period_end: dates.at(-1) || null,
    rainfall_mm: rainfall,
    reference_et_mm: referenceET,
    reference_balance_mm: complete
      ? round(rainfall-referenceET) : null,
    limitations: result.limitations
  };
}

function soilAssessment(result) {
  if (!["available","partial","stale"].includes(result.status))
    return result;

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
    limitations: result.limitations
  };
}

async function vegetationAssessment(farmId) {
  const collection = await Collection.findOne({farmId}).lean();
  const sensor = collection?.sensor || "sentinel-2";

  const rows = await Observation.find({
    farmId,
    sensor
  }).sort({acquiredAt:-1}).limit(400).lean();

  if (!rows.length) return {
    ...unavailable(collection?.lastError
      ? "Satellite collection encountered a problem. Review its status."
      : collection?.enabled
        ? "Satellite collection has yet to save a scene."
        : "No processed observations for the selected sensor. Enable automatic satellite collection."),
    source:sensor==="landsat"?"USGS Landsat 8/9":"Copernicus Sentinel-2",
    sensor,collection_enabled:collection?.enabled===true
  };

  return assessVegetationRows(rows,sensor);
}

function assessVegetationRows(rows,sensor="sentinel-2",now=new Date()) {
  const eligible = rows.filter(row =>
    row.sensor === sensor &&
    row.acquiredAt &&
    Number.isFinite(Date.parse(row.acquiredAt)) &&
    Date.parse(row.acquiredAt) <= now.getTime()
  );

  const {periods,series} = summarizeVegetation(eligible);
  const evidence = satelliteEvidence(eligible,sensor,now);

  const stale = [evidence.ndvi,evidence.ndmi].some(
    item => item.status === "stale"
  );

  const status = evidence.status === "unavailable" && stale
    ? "stale" : evidence.status;

  const latestDates = [evidence.ndvi.date,evidence.ndmi.date]
    .filter(Boolean).sort();

  return {
    status,
    source: sensor==="landsat"
      ? "USGS Landsat 8/9"
      : "Copernicus Sentinel-2",
    sensor,
    kind: "satellite_observation",
    stored_observations: rows.length,
    latest_acquisition: latestDates.at(-1) || null,
    evidence,
    periods,
    series,
    reason: status === "stale"
      ? "New satellite observations needed"
      : status !== "unavailable" ? undefined :
      "No comparable vegetation observation with sufficient valid coverage.",
    limitations: "Vegetation indices are not direct disease or nutrient measurements."
  };
}

function marketAssessment(result, now = new Date(), scope = null) {
  if (result.status !== "available") return result;

  if (result.unit !== "INR/quintal")
    return unavailable("Unverified commodity price unit.");

  const today = indianDate(now);

  const normalizeLabel = value => String(value ?? "").normalize("NFKC").trim().toLowerCase().replace(/\s+/g," ");
  const rows = (Array.isArray(result.records) ? result.records : []).filter(row =>
    row && (!scope || (
      normalizeLabel(row.state) === "tamil nadu" &&
      normalizeLabel(row.district) === normalizeLabel(scope.district) &&
      normalizeLabel(row.commodity) === normalizeLabel(scope.crop)
    )) && validDate(row.observed_date) &&
    row.observed_date <= today &&
    finite(row.min_price) &&
    finite(row.modal_price) &&
    finite(row.max_price) &&
    row.min_price >= 0 &&
    row.min_price <= row.modal_price &&
    row.modal_price <= row.max_price
  );

  if (!rows.length)
    return { ...unavailable("No valid reported market prices."), source:result.source,
             reason_code:"no_matching_prices" };

  const latest = rows.map(r => r.observed_date).sort().at(-1);
  const ageDays = Math.floor(
    (Date.parse(today)-Date.parse(latest))/86400000
  );

  const current = rows.filter(r => r.observed_date === latest);

  const groups = new Map();

  for (const row of current) {
    const key = JSON.stringify([row.variety,row.grade]);

    if (!groups.has(key)) groups.set(key, []);

    groups.get(key).push({
      market: row.market,
      district: row.district,
      variety: row.variety,
      grade: row.grade,
      modal_price_per_kg: round(row.modal_price/100),
      min_price_per_kg: round(row.min_price/100),
      max_price_per_kg: round(row.max_price/100)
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
    comparable_groups: [...groups.values()].map(group =>
      group.sort((a,b) =>
        b.modal_price_per_kg-a.modal_price_per_kg
      ).slice(0,10)
    ),
    incomplete_coverage: Boolean(
      result.truncated || result.next_offset
    ),
    limitations: "Reported wholesale prices, not guaranteed offers. Transport, fees and demand are not included."
  };
}

async function savedMarketEvidence({district,crop},now) {
  if (CommodityPrice.db.readyState!==1) return null;
  const today=indianDate(now);
  const cutoff=new Date(Date.parse(today)-30*86400000).toISOString().slice(0,10);
  const records=await CommodityPrice.find({
    state:"Tamil Nadu",district,commodity:crop,observed_date:{$gte:cutoff,$lte:today}
  }).sort({observed_date:-1,_id:1}).limit(51).maxTimeMS(1500).lean();
  if (!records.length) return null;
  return {status:"available",unit:"INR/quintal",source:"Saved reported wholesale prices",
    records:records.slice(0,50),truncated:records.length>50};
}

async function marketWithFallback(request, query, scope, now, loadSaved) {
  const live=await safe(async()=>marketAssessment(await request("/commodity?"+query),now,scope));
  if (live.status==="available") return live;
  const saved=await safe(async()=>{
    const evidence=await loadSaved(scope,now);
    return evidence ? marketAssessment(evidence,now,scope) : unavailable("No matching prices have been stored.");
  });
  if (!saved.report_date || (live.report_date && live.report_date>=saved.report_date)) return live;
  return {...saved,mode:"saved",provider_issue:live.reason_code,coverage:live.coverage,
    reason:"Showing saved market reports because no newer matching reports were available."};
}

function buildFindings(weather, soil, vegetation, market, cropWater, cropDevelopment) {
  const findings = [];

  function add(category, title, explanation, evidence) {
    findings.push({category,title,explanation,evidence:{
      ...evidence,source:evidence.source || null,timestamp:evidence.timestamp || null
    }});
  }

  if (weather.status === "available") {
    if (finite(weather.reference_balance_mm)) {
      const balance = weather.reference_balance_mm;

      add(
        "water",
        balance < 0
          ? "Rainfall may not cover reference water loss"
          : "Forecast rainfall meets or exceeds reference water loss",
        "Check field moisture and irrigation records. This balance does not calculate crop-specific irrigation requirements.",
        {
          source: weather.source,
          timestamp: weather.retrieved_at,
          rainfall_mm: weather.rainfall_mm,
          reference_et_mm: weather.reference_et_mm,
          balance_mm: balance,
          start: weather.period_start,
          end: weather.period_end
        }
      );
    }

    const humidity = weather.current?.relative_humidity_2m;

    if (finite(humidity) && humidity >= 90) {
      add(
        "weather",
        "High modeled atmospheric humidity",
        "Check leaf wetness and visible crop symptoms. Humidity alone does not establish disease.",
        {source:weather.source,timestamp:weather.current?.time || weather.retrieved_at,
          timezone:weather.calendar_timezone,humidity_percent:humidity}
      );
    }
  }

  if (["available","partial"].includes(soil.status)) {
    const ph = soil.properties.find(p =>
      p.property === "phh2o" && finite(p.mean)
    );

    if (ph) {
      add(
        "soil",
        "Estimated surface soil pH: " + ph.mean,
        "Use a field soil test before changing fertilizer or soil amendments. Regional estimates may differ from the actual field.",
        {
          source:soil.source,
          timestamp:soil.retrieved_at,
          depth:ph.depth,
          mean:ph.mean,
          lower:ph["Q0.05"],
          upper:ph["Q0.95"]
        }
      );
    }

    if (soil.texture?.status === "available") {
      add(
        "soil",
        "Estimated soil texture: " + soil.texture.class,
        "Inspect field drainage and root-zone conditions. Surface texture alone does not determine irrigation needs.",
        {source:soil.source,timestamp:soil.retrieved_at,depth:soil.texture.depth}
      );
    }
  }

  const moisture = vegetation.evidence?.ndmi;
  const greenness = vegetation.evidence?.ndvi;
  const seasonalGreenness = vegetation.series?.NDVI?.calendar_reference;
  if (greenness?.status === "available" && finite(greenness.value) &&
      finite(seasonalGreenness?.minimum) && greenness.value < seasonalGreenness.minimum) {
    add(
      "vegetation",
      "Satellite greenness is below the recorded same-month range",
      "Inspect the field and check planting, harvest and canopy changes. A lower vegetation index does not identify a cause. Review again after the next usable image.",
      {source:vegetation.source,timestamp:greenness.acquired_at || greenness.date,
        ndvi:greenness.value,coverage:greenness.coverage,
        calendar_month:greenness.date?.slice(5,7),
        historical_minimum:seasonalGreenness.minimum,historical_maximum:seasonalGreenness.maximum,
        historical_dates:seasonalGreenness.samples,historical_years:seasonalGreenness.years,
        criteria_url:"https://www.usgs.gov/special-topics/remote-sensing-phenology/science/ndvi-foundation-remote-sensing-phenology"}
    );
  }

  if (moisture?.status === "available" &&
      finite(moisture.change?.difference) &&
      moisture.change.difference <= -0.1) {
    add(
      "vegetation",
      "Satellite moisture index has declined",
      "Inspect recent field conditions and irrigation records. Crop development and field operations may also explain the change.",
      {
        source:vegetation.source,
        timestamp:moisture.acquired_at || moisture.date,
        change:moisture.change.difference,
        latest:{date:moisture.date,value:moisture.value,coverage:moisture.coverage},
        previous:moisture.change.previous_date
      }
    );
  }

  if (market.status === "available") {
    const reports=(market.comparable_groups || []).slice(0,4).flat().slice(0,12)
      .map(row=>[row.market,row.variety,row.grade,row.modal_price_per_kg])
      .sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
    add(
      "market",
      "Recent market reports are available",
      "Compare markets for the same variety and grade. Confirm actual selling prices and transport costs before arranging a sale.",
      {source:market.source,timestamp:market.report_date,provider_retrieved_at:market.provider_retrieved_at,
        unit:"INR/kg",reports}
    );
  }

  if (cropDevelopment?.stage) {
    add("crop","Estimated crop stage",
      "Use the planting date as a guide and check the actual crop stage in the field.",
      {source:"Farmer-confirmed planting profile",timestamp:cropDevelopment.profile_updated_at,
        planting_date:cropDevelopment.planting_date,stage:cropDevelopment.stage,
        stage_start:cropDevelopment.stage_start,stage_end:cropDevelopment.stage_end});
  }

  if (cropWater?.status === "available") {
    add("water","Crop water estimate",
      "Compare rain with estimated crop water use, then check field moisture and irrigation records.",
      {source:cropWater.source,timestamp:weather.retrieved_at,weather_source:weather.source,
        rainfall_minus_crop_et_mm:cropWater.rainfall_minus_crop_et_mm,
        covered_days:cropWater.covered_days,start:cropWater.period_start,end:cropWater.period_end});

    if (weather.status==="available" && cropWater.period_start===weather.period_start &&
        cropWater.period_end===weather.period_end && finite(cropWater.rainfall_minus_crop_et_mm) &&
        finite(weather.reference_balance_mm) && cropWater.rainfall_minus_crop_et_mm*weather.reference_balance_mm<0) {
      add("water","The water estimates point in different directions",
        "Reference water loss and crop-specific water use can differ. Check field moisture and irrigation records before acting.",
        {source:cropWater.source,timestamp:weather.retrieved_at,
          reference_balance_mm:weather.reference_balance_mm,crop_balance_mm:cropWater.rainfall_minus_crop_et_mm});
    }
  }

  return findings;
}

async function assessFarm(farm, dependencies = {}) {
  const request = dependencies.intelligence || intelligence;
  const readVegetation =
    dependencies.vegetationAssessment || vegetationAssessment;
  const loadProfile = dependencies.loadProfile || (id=>CropProfile.findOne({farmId:id}).lean());

  const error = validateFarm(farm);

  if (error) return unavailable(error);

  const [longitude,latitude] = farm.location.coordinates;
  const coords = {longitude,latitude};

  const crop = farm.cropType?.trim();
  const startedAt = dependencies.now || new Date();
  const query = new URLSearchParams({
    state:"Tamil Nadu",
    district:farm.district,
    check_coverage:"true",
    ...(crop ? {crop} : {})
  });
  const measure = async (name,task) => {
    const start=performance.now();
    const result=await safe(task);
    return {...result,source:result.source||name,elapsed_ms:Math.round(performance.now()-start)};
  };

  const [rawWeather,soil,vegetation,market,yieldDomain,profile] =
    await Promise.all([
      measure("Open-Meteo",() => request("/weather",coords)),
      measure("ISRIC SoilGrids 2.0",async () => soilAssessment(
        await request("/soil",coords)
      )),
      measure("Stored satellite observations",() => readVegetation(farm.id)),
      crop
        ? measure("AGMARKNET",()=>marketWithFallback(request,query,{district:farm.district,crop},startedAt,
            dependencies.loadSavedMarket || savedMarketEvidence))
        : Promise.resolve(unavailable("Specify the farm crop.")),
      safe(() => request("/yield-domain")),
      farm._id ? safe(() => loadProfile(farm._id)) : null
    ]);

  // A provider can timestamp its response after this assessment request started.
  const now = dependencies.now || new Date();
  const weather = {...weatherAssessment(rawWeather,now),elapsed_ms:rawWeather.elapsed_ms};
  const cropWater = await safe(() => assessCropWater(farm,{
    loadProfile:async()=>profile?.plantingDate ? profile : null,
    fetchWeather:async()=>weather.status==="available" ? rawWeather : weather
  }));
  const {normalizeCrop,cropStageWindow} = require("./cropWater");
  const profileMatches = profile?.plantingDate && validDate(profile.plantingDate) &&
    normalizeCrop(profile.crop) === normalizeCrop(crop);
  const stage = profileMatches
    ? cropStageWindow(profile.plantingDate,profile.stageDurations,indianDate(now))
    : null;
  const cropDevelopment = profileMatches ? {
    planting_date:profile.plantingDate,variety:profile.variety || null,
    profile_updated_at:profile.updatedAt || null,
    stage:null,...stage
  } : null;
  const normalized = value => String(value ?? "").trim().toLowerCase();
  const referenceSeasons = (Array.isArray(yieldDomain.combinations) ? yieldDomain.combinations : [])
    .filter(row => normalized(row.state)==="tamil nadu" && normalized(row.district)===normalized(farm.district)
      && normalizeCrop(row.crop)===normalizeCrop(crop))
    .map(row=>row.season);
  const sources = {weather,soil,vegetation,market};

  const available = Object.values(sources).filter(
    source => source.status === "available"
  ).length;

  const partial = Object.values(sources).some(
    source => source.status === "partial"
  );

  return {
    status: available === 4 ? "available"
      : available || partial ? "partial" : "unavailable",
    generated_at: now.toISOString(),
    farm: {
      name:farm.farmName,
      crop,
      district:farm.district,
      area_hectares:farm.areaSource==="boundary_geodesic_estimate" && finite(farm.area) ? farm.area : null,
      district_verification:"user_reported"
    },
    sources,
    crop_development:cropDevelopment,
    crop_water:cropWater,
    findings:buildFindings(weather,soil,vegetation,market,cropWater,cropDevelopment),
    yield_model: {
      status:"unavailable",
      historical_prediction_year:
        yieldDomain.prediction_year || null,
      historical_reference_available:referenceSeasons.length>0,
      historical_seasons:[...new Set(referenceSeasons)],
      source:yieldDomain.source || null,
      reason:"Current-season yield predictions require a modern validated model. Historical estimates are not current predictions."
    },
    limitations: [
      "Regional screening does not replace field inspection.",
      "No direct disease diagnosis or guaranteed market outcome.",
      "District is user-reported, not independently geocoded."
    ]
  };
}

module.exports = {
  assessFarm,
  validateFarm,
  weatherAssessment,
  soilAssessment,
  marketAssessment,
  assessVegetationRows,
  buildFindings
};
