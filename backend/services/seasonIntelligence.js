const Season = require("../models/FarmSeason"),
  Plot = require("../models/FarmPlot"),
  Observation = require("../models/Observation");
const { summary } = require("./farmLedger");
const { indianDate } = require("./localDates");
function linkedOutcomes(season, outcomes) {
  return outcomes
    .filter((o) => String(o.seasonId) === String(season._id))
    .map((o) => {
      const event = (season.events || []).find((e) => String(e._id) === String(o.eventId)),
        valid = event && !event.voidedAt;
      return {
        action_id: o.actionId,
        plan_revision: o.planRevision,
        event_id: String(o.eventId),
        linked_at: o.at,
        observation_date: event?.date || null,
        record_state: !event ? "missing" : event.voidedAt ? "voided" : "active",
        kind: event?.kind || null,
        // Amounts refer to existing diary entries; NEVER add them to summary again.
        recorded_amount_paise: valid ? (event.amountPaise ?? null) : null,
        recorded_quantity: valid ? (event.quantity ?? null) : null,
        unit: valid ? (event.unit ?? null) : null,
        verification: "farmer_entered_not_independently_verified",
      };
    })
    .sort((a, b) => +new Date(a.linked_at) - +new Date(b.linked_at));
}
async function assessSeason(farm, season, dependencies = {}) {
  const plot = season.plotId
    ? await (dependencies.loadPlot || ((id) => Plot.findOne({ _id: id, farmId: farm._id }).lean()))(
        season.plotId,
      )
    : null;
  if (season.plotId && !plot)
    throw Object.assign(new Error("Season plot missing; evidence withheld"), { status: 409 });
  const dates = {
    start: new Date(season.startDate + "T00:00:00+05:30"),
    end: season.endDate ? new Date(season.endDate + "T23:59:59.999+05:30") : new Date(),
  };
  const scopedModel = plot ? require("../models/PlotSatellite").Observation : Observation;
  const observations = await (
    dependencies.loadObservations ||
    ((query) =>
      scopedModel
        .find(query)
        .select("sensor acquiredAt processedAt provider validCoverage qualityFlags result")
        .sort({ acquiredAt: -1 })
        .limit(60)
        .lean())
  )({
    farmId: farm._id,
    ...(plot ? { plotId: plot._id, geometryHash: require("./farmLedger").requestHash(plot.boundaries) } : {}),
    acquiredAt: { $gte: dates.start, $lte: dates.end },
  });
  const active = (season.events || []).filter((e) => !e.voidedAt),
    today = indianDate();
  const farmView = {
    ...farm,
    id: String(farm._id),
    cropType: season.crops[0]?.crop,
    area: season.areaHa,
    ...(plot ? { location: plot.location, boundaries: plot.boundaries } : {}),
  };
  const temporal = season.status === "closed" || season.startDate > today;
  // Identical weather/soil requests deduplicate at the common provider gateway;
  // crop and market evidence remain separate for every registered intercrop.
  const vegetation = require("./farmAssessment").assessVegetationRows(
    observations,
    observations[0]?.sensor || "sentinel-2",
  );
  const cropAssessments = await Promise.all(
    season.crops.map(async (crop) => ({
      crop: crop.crop,
      variety: crop.variety || "",
      stage_context: crop.plantingDate
        ? require("./cropWater").cropStageWindow(crop.plantingDate, crop.stageDurations, today)
        : null,
      assessment: temporal
        ? { status: "unavailable", reason: "Current forecasts are withheld for closed or future seasons" }
        : await (dependencies.assess || require("./farmAssessment").assessFarm)(
            { ...farmView, cropType: crop.crop },
            {
              lifecycle: [season],
              loadProfile: async () =>
                season.mode === "single_crop" && crop.plantingDate
                  ? { ...crop, updatedAt: season.updatedAt }
                  : null,
              vegetationAssessment: async () => vegetation,
            },
          ),
    })),
  );
  const assessment = cropAssessments[0]?.assessment || {
    status: "unavailable",
    reason: "No registered season crops",
  };
  const historical = await (
    dependencies.loadSeasons ||
    (() =>
      Season.find({ farmId: farm._id, plotId: season.plotId || null, status: "closed" })
        .select("-events.photo")
        .sort({ startDate: -1, _id: -1 })
        .limit(20)
        .lean())
  )();
  const outcomes = await (
    dependencies.loadOutcomes ||
    (async () => {
      const twin = await require("../models/FarmTwin").findById(farm._id).select("outcomes").lean();
      return twin?.outcomes || [];
    })
  )();
  const findings = active
    .filter(
      (e) =>
        ["irrigation", "activity", "growth_stage", "harvest", "sale"].includes(e.kind) &&
        e.date <= today &&
        Date.now() - Date.parse(e.date + "T00:00:00+05:30") <= 7 * 86400000,
    )
    .slice(-20)
    .map((e) => ({
      category: "crop",
      title: e.kind,
      explanation: e.note || "Farmer-entered activity; not independently observed",
      evidence: {
        source: "Farmer season diary",
        timestamp: new Date(e.date + "T00:00:00+05:30").toISOString(),
        recorded_at: e.recordedAt,
        observation_date: e.date,
        event_id: String(e._id),
      },
    }));
  const proposed = temporal
    ? []
    : require("./farmTwin").buildPlan({
        findings: [...cropAssessments.flatMap((row) => row.assessment.findings || []), ...findings],
        generatedAt: new Date(),
      });
  const actions = [...new Map(proposed.map((action) => [action.id, action])).values()];
  return {
    status: "partial",
    season_id: String(season._id),
    plot_id: plot ? String(plot._id) : null,
    generated_at: new Date().toISOString(),
    assessment,
    crop_assessments: cropAssessments,
    crops: season.crops,
    mode: season.mode,
    farmer_records: active.map(({ photo, ...event }) => event),
    accounting: summary(season),
    action_outcomes: linkedOutcomes(season, outcomes),
    season_comparisons: historical.map((s) => ({
      season_id: String(s._id),
      name: s.name,
      start_date: s.startDate,
      crops: s.crops,
      summary: summary(s),
    })),
    satellite_reference: {
      scope: plot ? "plot_processed_observations" : "whole_farm_observations",
      observations,
    },
    actions,
    limitations: [
      "Crop stage durations are not inferred from season start. Explicit season-specific agronomic parameters are required.",
      "Intercrop water use is not the sum of independent monocrop requirements.",
      "Satellite observations are restricted to the saved geometry and season dates.",
      "Farmer records are unverified user entries, not field validation.",
    ],
  };
}
module.exports = { assessSeason, linkedOutcomes };
