const CropProfile = require("../models/CropProfile");

function validTamilNaduPosition(coords) {
  return (
    Array.isArray(coords) &&
    coords.length === 2 &&
    coords.every(Number.isFinite) &&
    coords[0] >= 76 &&
    coords[0] <= 81 &&
    coords[1] >= 8 &&
    coords[1] <= 14
  );
}

const { intelligence } = require("./intelligenceService");
const { cropWaterAssessment, normalizeCrop } = require("./cropWater");

async function assessCropWater(farm, dependencies = {}) {
  const loadProfile = dependencies.loadProfile || ((id) => CropProfile.findOne({ farmId: id }).lean());

  const history = dependencies.history;
  const fetchWeather =
    dependencies.fetchWeather ||
    ((coords) =>
      history
        ? intelligence("/crop-weather-history", { ...coords, ...history })
        : intelligence("/weather", coords));

  const profile = await loadProfile(farm._id);

  if (!profile)
    return {
      status: "unavailable",
      reason: "Save the crop planting date and stage durations first.",
    };

  if (normalizeCrop(profile.crop) !== normalizeCrop(farm.cropType))
    return {
      status: "unavailable",
      reason: "The saved crop profile no longer matches this farm.",
    };

  const coordinates = farm.location?.coordinates;

  if (!validTamilNaduPosition(coordinates))
    return {
      status: "unavailable",
      reason: "Confirm the farm coordinates within the supported Tamil Nadu region.",
    };

  let weather;

  try {
    weather = await fetchWeather({
      longitude: coordinates[0],
      latitude: coordinates[1],
    });
  } catch {
    return {
      status: "unavailable",
      reason: "Weather provider could not be reached.",
    };
  }

  if (weather?.status !== "available")
    return {
      status: "unavailable",
      reason: weather?.reason || "Weather data unavailable.",
    };

  const dates = weather.data?.daily?.time;
  if (
    history &&
    (weather.period_kind !== "archive" ||
      weather.calendar_timezone !== "Asia/Kolkata" ||
      !Array.isArray(dates) ||
      dates[0] !== history.start_date ||
      dates.at(-1) !== history.end_date ||
      dates.length !== 1 + (Date.parse(history.end_date) - Date.parse(history.start_date)) / 86400000)
  )
    return { status: "unavailable", reason: "Archived weather did not match the requested Indian dates." };

  const result = cropWaterAssessment({
    crop: profile.crop,
    plantingDate: profile.plantingDate,
    stageDurations: profile.stageDurations,
    floodedRiceReference: profile.floodedRiceReference,
    daily: weather.data?.daily,
  });

  return {
    ...result,
    weather_source: weather.source,
    weather_kind: weather.kind,
    weather_retrieved_at: weather.retrieved_at,
    weather_cache_hit: weather.cache_hit,
    ...(history
      ? { period_kind: "archive", calendar_timezone: "Asia/Kolkata", weather_source_url: weather.source_url }
      : {}),
    generated_at: new Date().toISOString(),
    variety: profile.variety || null,
  };
}

module.exports = { assessCropWater };
