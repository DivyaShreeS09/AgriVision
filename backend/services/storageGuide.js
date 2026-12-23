const guide = require("../data/storage.json"),
  { normalizeCrop } = require("./cropWater");

/** Published storage limits for one crop: dry grain by moisture, fresh produce by temperature. */
function storageGuide(cropName) {
  const crop = normalizeCrop(cropName),
    { dry, fresh, verified_on } = guide,
    moisture = Object.hasOwn(dry.moisture_percent, crop) ? dry.moisture_percent[crop] : null,
    conditions = Object.hasOwn(fresh.crops, crop) ? fresh.crops[crop] : null;
  if (moisture)
    return {
      kind: "dry",
      crop,
      verified_on,
      source: dry.source,
      url: dry.url,
      moisture_percent: moisture,
      months: dry.months,
      steps: dry.steps,
    };
  if (conditions)
    return { kind: "fresh", crop, verified_on, source: fresh.source, url: fresh.url, conditions };
  return { kind: "none", crop, verified_on };
}

module.exports = { storageGuide };
