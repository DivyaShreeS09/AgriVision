const SoilTest = require("../models/SoilTest"),
  Season = require("../models/FarmSeason");
const { intelligence } = require("./intelligenceService"),
  { rateSoil, SOURCE } = require("./soilRating");
const { assessSuitability, referenceInfo } = require("./cropSuitability");
const TEST_VALID_DAYS = 3 * 365;
const daysOld = (date) => Math.floor((Date.now() - Date.parse(date + "T00:00:00+05:30")) / 86400000);
const coordinatesOf = (farm) => ({
  longitude: farm.location.coordinates[0],
  latitude: farm.location.coordinates[1],
});
const rated = (test) => ({
  ...test,
  ratings: rateSoil(test),
  age_days: daysOld(test.sampleDate),
  basis: "farmer_entered_laboratory_report",
});
async function soilTests(farmId) {
  return (await SoilTest.find({ farmId }).sort({ sampleDate: -1, _id: -1 }).limit(100).lean()).map(rated);
}
/** The newest usable laboratory pH for the whole field. */
const currentSoilTest = (tests) =>
  tests.find((t) => !t.voidedAt && !t.plotId && Number.isFinite(t.ph) && t.age_days <= TEST_VALID_DAYS);
async function soilEvidence(farm) {
  const [tests, modeled] = await Promise.all([
    soilTests(farm._id),
    intelligence("/soil", coordinatesOf(farm)).catch(() => ({
      status: "unavailable",
      reason: "Soil estimates could not be reached.",
    })),
  ]);
  return { tests, modeled, rating_source: SOURCE, valid_days: TEST_VALID_DAYS };
}
async function suitability(farm, { sowingMonth, irrigated, waterMm }, dependencies = {}) {
  const request = dependencies.intelligence || intelligence;
  const [climate, evidence, last] = await Promise.all([
    request("/climatology", coordinatesOf(farm)).catch(() => null),
    (dependencies.soilEvidence || soilEvidence)(farm),
    dependencies.lastSeason
      ? dependencies.lastSeason()
      : Season.findOne({ farmId: farm._id })
          .select("name startDate crops")
          .sort({ startDate: -1, _id: -1 })
          .lean(),
  ]);
  if (climate?.status !== "available")
    return {
      status: "unavailable",
      reason: climate?.reason || "Climate averages could not be reached. Suitability needs them.",
    };
  const test = currentSoilTest(evidence.tests);
  const modeled = evidence.modeled?.properties?.find(
    (p) => p.property === "phh2o" && Number.isFinite(p.mean),
  );
  const ph = test?.ph ?? modeled?.mean ?? null,
    phBasis = test ? "laboratory_report" : modeled ? "modeled_estimate" : "missing";
  const phRange =
    !test && Number.isFinite(modeled?.["Q0.05"]) && Number.isFinite(modeled?.["Q0.95"])
      ? [modeled["Q0.05"], modeled["Q0.95"]]
      : null;
  const previous = last?.crops?.[0]?.crop || null;
  return {
    status: "available",
    sowing_month: sowingMonth,
    irrigated,
    water_mm: waterMm ?? null,
    area_ha: farm.areaUnit === "hectares" && Number.isFinite(farm.area) ? farm.area : null,
    previous_crop: previous,
    previous_season: last ? { name: last.name, start_date: last.startDate } : null,
    climate: {
      source: climate.source,
      source_url: climate.source_url,
      period: climate.period,
      limitations: climate.limitations,
      mean_temperature_c: climate.mean_temperature_c,
      rain_mm_per_day: climate.rain_mm_per_day,
    },
    soil_ph: { value: ph, basis: phBasis, range: phRange, sample_date: test?.sampleDate || null },
    reference: referenceInfo,
    crops: assessSuitability({
      climate,
      ph,
      phBasis,
      phRange,
      sowingMonth,
      irrigated,
      waterMm,
      previousCrop: previous,
    }),
    evidence: {
      temperature: "climate_average",
      rainfall: "climate_average",
      ph: phBasis,
      water_supply: !irrigated ? "rain_only" : waterMm ? "farmer_stated_amount" : "not_stated",
      not_assessed: ["drainage", "salinity", "soil_depth", "variety", "pests", "water_rights"],
    },
    limitations: [
      "Scores compare climate averages and soil pH with FAO crop limits. They are not yield or profit predictions.",
      "Variety, drainage, salinity, soil depth, pests and water rights are not included.",
      "The score uses the weakest factor. Its range covers the published crop duration and the soil map's pH interval, not every uncertainty.",
      "Irrigation counts towards the score only when an amount is given. Water lost in channels, puddling and seepage is extra.",
    ],
  };
}
module.exports = { coordinatesOf, currentSoilTest, soilTests, soilEvidence, suitability, TEST_VALID_DAYS };
