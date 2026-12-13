const { historicalForecast } = require("./commodityForecast");

const DAY = 86400000;

function marketAnalytics(rows) {
  if (!rows.length) {
    return {
      status: "unavailable",
      reason: "No stored observations for this market series."
    };
  }

  const series = [...rows].sort(
    (a,b) => a.observed_date.localeCompare(b.observed_date)
  );

  const values = series.map(row => row.modal_price);
  const sorted = [...values].sort((a,b) => a-b);
  const n = values.length;
  const mean = values.reduce((a,b) => a+b,0) / n;

  const median = n % 2
    ? sorted[Math.floor(n/2)]
    : (sorted[n/2-1] + sorted[n/2]) / 2;

  const first = series[0];
  const last = series.at(-1);

  const span = Math.round(
    (Date.parse(last.observed_date) -
     Date.parse(first.observed_date)) / DAY
  ) + 1;

  const dates = new Set(
    series.map(row => row.observed_date)
  );

  const changes = [];

  for (let i=1; i<n; i++) {
    const gap = Date.parse(series[i].observed_date) -
      Date.parse(series[i-1].observed_date);

    if (gap === DAY && values[i-1] > 0) {
      changes.push(
        (values[i]-values[i-1])/values[i-1]*100
      );
    }
  }

  const averageChange = changes.length
    ? changes.reduce((a,b)=>a+b,0)/changes.length
    : null;

  const volatility = changes.length >= 2
    ? Math.sqrt(
        changes.reduce(
          (sum,value)=>sum+(value-averageChange)**2,0
        )/(changes.length-1)
      )
    : null;

  const forecast = historicalForecast(series);

  return {
    status: "available",
    unit: "INR/quintal",
    reported_dates: dates.size,
    first_reported_date: first.observed_date,
    last_reported_date: last.observed_date,
    calendar_span_days: span,
    missing_dates: span-dates.size,
    coverage_percent: dates.size/span*100,
    minimum_modal_price: sorted[0],
    maximum_modal_price: sorted.at(-1),
    mean_modal_price: mean,
    median_modal_price: median,
    latest_modal_price: last.modal_price,
    observed_change_percent:
      n >= 2 && first.modal_price > 0
        ? (last.modal_price-first.modal_price)/
          first.modal_price*100
        : null,
    daily_change_volatility_percent: volatility,
    consecutive_change_samples: changes.length,
    forecast_ready: forecast.status === "available",
    forecast_reason: forecast.reason ?? null,
    minimum_forecast_dates: 30,
    additional_dates_required: Math.max(0,30-dates.size),
    limitations:
      "Statistics describe stored reported modal prices only. " +
      "Missing observations are not interpolated. " +
      "Reporting coverage is not trading volume or demand."
  };
}

module.exports = { marketAnalytics };
