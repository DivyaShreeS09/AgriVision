const DAY = 86400000;
const { indianDate } = require("./localDates");
const { validDate } = require("./cropWater");

function historicalForecast(rows, now = new Date()) {
  const unavailable = (reason) => ({ status: "unavailable", reason });
  const today = indianDate(now);
  if (
    rows.some(
      (row) =>
        !validDate(row.observed_date) ||
        row.observed_date > today ||
        !Number.isFinite(row.modal_price) ||
        row.modal_price <= 0,
    ) ||
    new Set(rows.map((row) => row.observed_date)).size !== rows.length
  )
    return unavailable("The price series contains invalid, duplicate or future reports.");
  const series = [...rows].sort((a, b) => a.observed_date.localeCompare(b.observed_date));
  if (series.length < 30)
    return unavailable(
      "At least 30 reported dates for the same market, crop, variety and grade are required.",
    );
  const value = (row) => row.modal_price;
  const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const i = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
  };
  const errors = { persistence: [], recent_median: [], weekly_naive: [] };
  const times = series.map((row) => Date.parse(row.observed_date));
  const pricesByDate = new Map(times.map((time, i) => [time, value(series[i])]));
  for (let i = Math.max(7, Math.floor(series.length * 0.5)); i < series.length; i++) {
    const weeklyPrice = pricesByDate.get(times[i] - 7 * DAY);
    if (times[i] - times[i - 1] !== DAY || times[i] - times[i - 7] > 14 * DAY || weeklyPrice === undefined)
      continue;
    errors.persistence.push(Math.abs(value(series[i]) - value(series[i - 1])));
    errors.recent_median.push(Math.abs(value(series[i]) - median(series.slice(i - 7, i).map(value))));
    errors.weekly_naive.push(Math.abs(value(series[i]) - weeklyPrice));
  }
  if (errors.persistence.length < 12)
    return unavailable("Insufficient consecutive-day holdout observations. Missing dates were not filled.");
  const mae = (entries) => entries.reduce((a, b) => a + b, 0) / entries.length;
  const split = Math.floor(errors.persistence.length / 2);
  const method =
    mae(errors.recent_median.slice(0, split)) < mae(errors.persistence.slice(0, split))
      ? "recent_median"
      : "persistence";
  const distribution = errors[method].slice(split).sort((a, b) => a - b);
  const target = new Date(times.at(-1) + DAY).toISOString().slice(0, 10);
  if (target < today || times.at(-1) - times.at(-7) > 14 * DAY)
    return unavailable(
      "The last reported date is stale or recent coverage is too sparse for a next-day forecast.",
    );
  const estimate = method === "persistence" ? value(series.at(-1)) : median(series.slice(-7).map(value));
  return {
    status: "available",
    unit: "INR/quintal",
    date: target,
    calendar_timezone: "Asia/Kolkata",
    estimate,
    method,
    last_reported_date: series.at(-1).observed_date,
    evaluation_samples: distribution.length,
    mae: Object.fromEntries(Object.entries(errors).map(([name, values]) => [name, mae(values.slice(split))])),
    absolute_error_p90: distribution[Math.ceil(distribution.length * 0.9) - 1],
    limitations:
      "Method selection used earlier validation dates. Chronological next-day error is from later held-out dates. It describes the tested sample and is not a calibrated prediction interval.",
  };
}
module.exports = { historicalForecast };
