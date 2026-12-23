const { indianDate } = require("./localDates");
function compareObservations(before, after, performedAt) {
  const time = (row) => +new Date(row.acquiredAt);
  const start = performedAt.start || performedAt,
    end = performedAt.end || performedAt;
  if (
    !before ||
    !after ||
    !Number.isFinite(time(before)) ||
    !Number.isFinite(time(after)) ||
    !before.result?.collection ||
    !before.result?.processing_method ||
    before.sensor !== after.sensor ||
    before.resolutionM !== after.resolutionM ||
    before.result.collection !== after.result?.collection ||
    before.result.processing_method !== after.result?.processing_method ||
    time(before) > +start ||
    time(after) <= +end ||
    time(after) <= time(before) ||
    time(after) > Date.now()
  )
    throw Object.assign(
      new Error(
        "Before/after observations must bracket the full recorded action interval and share sensor, resolution and processing",
      ),
      { status: 422 },
    );
  const pair = [before, after].map((row) => row.result?.indices?.NDVI);
  if (pair.some((s) => !s || !Number.isFinite(s.mean) || s.mean < -1 || s.mean > 1 || s.valid_coverage < 0.5))
    throw Object.assign(new Error("Comparable NDVI coverage is insufficient"), { status: 422 });
  return {
    metric: "NDVI",
    before: pair[0].mean,
    after: pair[1].mean,
    difference: pair[1].mean - pair[0].mean,
    before_at: before.acquiredAt,
    after_at: after.acquiredAt,
    source: "Stored comparable satellite observations",
    interpretation:
      "Descriptive change only; crop stage, weather and other interventions may explain it. No causal efficacy or diagnosis is established.",
  };
}
function describeEvent(event, plan) {
  if (!Number.isFinite(Date.parse(plan?.publishedAt)))
    throw Object.assign(
      new Error("The plan publication time is missing; reassess before linking implementation"),
      { status: 422 },
    );
  if (event.voidedAt || event.date < indianDate(new Date(plan.publishedAt)) || event.date > indianDate())
    throw Object.assign(
      new Error("Use an unvoided actual diary action dated on or after this plan was published"),
      { status: 422 },
    );
  const metrics = {};
  if (event.kind === "harvest" && event.unit === "kg") metrics.harvest_kg = event.quantity;
  if (event.kind === "sale") {
    metrics.sale_income_paise = event.amountPaise;
    metrics.sold_kg = event.quantity;
  }
  if (event.kind === "irrigation")
    metrics.irrigation = { quantity: event.quantity ?? null, unit: event.unit ?? null };
  return {
    kind: event.kind,
    observation_date: event.date,
    recorded_at: event.recordedAt,
    note: event.note,
    metrics,
    verification: "farmer_entered_not_independently_verified",
  };
}
module.exports = { compareObservations, describeEvent };
