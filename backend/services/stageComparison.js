const { normalizeCrop, cropStageWindow, validDate } = require("./cropWater"),
  { indianDate } = require("./localDates");
function alignStages(seasons, observations, cropFilter) {
  const series = [],
    omitted = [];
  for (const season of seasons)
    for (const crop of season.crops || []) {
      if (cropFilter && normalizeCrop(crop.crop) !== normalizeCrop(cropFilter)) continue;
      if (!validDate(crop.plantingDate)) {
        omitted.push({
          season_id: String(season._id),
          crop: crop.crop,
          reason: "Explicit crop planting date missing; season start is not substituted",
        });
        continue;
      }
      const matching = observations.filter(
        (row) =>
          String(row.plotId || "") === String(season.plotId || "") &&
          row.acquiredAt &&
          +new Date(row.acquiredAt) <= Date.now() &&
          indianDate(new Date(row.acquiredAt)) >= season.startDate &&
          (!season.endDate || indianDate(new Date(row.acquiredAt)) <= season.endDate),
      );
      const groups = new Map();
      for (const row of matching) {
        const stat = row.result?.indices?.NDVI,
          at = indianDate(new Date(row.acquiredAt)),
          age = (Date.parse(at) - Date.parse(crop.plantingDate)) / 86400000;
        if (
          age < 0 ||
          !Number.isFinite(stat?.mean) ||
          stat.mean < -1 ||
          stat.mean > 1 ||
          (stat.valid_coverage ?? row.validCoverage) < 0.5 ||
          !row.sensor ||
          !row.result.processing_method
        )
          continue;
        const key = [row.sensor, row.resolutionM, row.result.collection, row.result.processing_method].join(
          "|",
        );
        const points = groups.get(key) || [];
        points.push({
          observation_id: String(row._id),
          acquired_at: new Date(row.acquiredAt).toISOString(),
          age_days: age,
          ndvi: stat.mean,
          stage: cropStageWindow(crop.plantingDate, crop.stageDurations, at)?.stage || null,
          valid_coverage: stat.valid_coverage ?? row.validCoverage,
        });
        groups.set(key, points);
      }
      for (const [processing, points] of groups)
        series.push({
          season_id: String(season._id),
          plot_id: season.plotId ? String(season.plotId) : null,
          name: season.name,
          crop: crop.crop,
          variety: crop.variety || null,
          signal_scope:
            season.mode === "intercrop" ? "mixed_canopy_not_crop_isolated" : "registered_single_crop_context",
          planting_date: crop.plantingDate,
          processing,
          points: points.sort((a, b) => a.age_days - b.age_days),
        });
    }
  return {
    status: series.length ? "available" : "unavailable",
    series,
    omitted,
    limitations: [
      "Days after farmer-confirmed planting, not an inferred biological stage",
      "Different varieties, irrigation, weather, sensors or processing cannot be treated as controlled comparisons",
      "No interpolation, causal outcome attribution, yield prediction or invented missing observations",
    ],
  };
}
module.exports = { alignStages };
