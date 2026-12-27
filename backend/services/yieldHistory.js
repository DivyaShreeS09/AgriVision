const history = require("../data/yield-history.json"),
  { normalizeCrop } = require("./cropWater"),
  { requirement } = require("./cropSuitability"),
  { officialDistrict } = require("./marketNames");

// Districts formed after 2015 have no record of their own, so their former district is shown by name.
const formerDistrict = {
  Chengalpattu: "Kancheepuram",
  Ranipet: "Vellore",
  Tirupathur: "Vellore",
  Kallakurichi: "Viluppuram",
  Tenkasi: "Tirunelveli",
  Mayiladuthurai: "Nagapattinam",
};

/** What a district actually harvested in past years. It is never a forecast for a field. */
function yieldHistory(cropName, districtName) {
  const crop = requirement(cropName)?.key || normalizeCrop(cropName),
    district = officialDistrict(districtName),
    records = Object.hasOwn(history.crops, crop) ? history.crops[crop] : {},
    recorded = Object.hasOwn(records, district) ? district : formerDistrict[district];
  if (!recorded || !Object.hasOwn(records, recorded)) return { status: "unavailable", crop, district };
  return {
    status: "available",
    crop,
    district,
    recorded_district: recorded,
    ...records[recorded],
    unit: history.unit,
    period: history.period,
    milled: crop === "rice",
    source: history.source,
    source_url: history.source_url,
    license: history.license,
  };
}

module.exports = { yieldHistory };
