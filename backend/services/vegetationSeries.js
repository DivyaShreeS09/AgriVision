const indices = ["NDVI", "NDMI"];
const day = 86_400_000;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
}

function comparableDates(rows, index) {
  const candidates = rows.flatMap((row) => {
    if (
      row.sensor === "sentinel-2" &&
      (row.result?.collection !== "sentinel-2-c1-l2a" ||
        row.result?.processing_method !== "sentinel-c1-nearest-v3")
    )
      return [];
    const stat = row.result?.indices?.[index];
    const coverage = stat?.valid_coverage ?? row.validCoverage;
    if (
      !Number.isFinite(stat?.mean) ||
      stat.mean < -1 ||
      stat.mean > 1 ||
      !Number.isFinite(coverage) ||
      coverage < 0.5 ||
      coverage > 1
    )
      return [];
    const time = new Date(row.acquiredAt);
    if (!Number.isFinite(+time)) return [];
    return [
      {
        row,
        time,
        date: time.toISOString().slice(0, 10),
        value: stat.mean,
        coverage,
        method: row.result?.processing_method || "legacy",
      },
    ];
  });
  candidates.sort(
    (a, b) =>
      b.time - a.time || b.coverage - a.coverage || String(a.row.itemId).localeCompare(String(b.row.itemId)),
  );
  const method = candidates[0]?.method;
  const selected = new Map();
  for (const candidate of candidates) {
    if (candidate.method !== method) continue;
    const existing = selected.get(candidate.date);
    if (!existing || candidate.coverage > existing.coverage) selected.set(candidate.date, candidate);
  }
  return [...selected.values()].reverse();
}

function describeSeries(points) {
  const first = points[0],
    latest = points.at(-1),
    prior = points.at(-2);
  const elapsed = latest && first ? (+latest.time - +first.time) / day : 0;
  // Clear images in a row that all moved the same way, within the 45 days in which images are compared.
  let start = points.length - 1;
  const direction = prior ? Math.sign(latest.value - prior.value) : 0;
  while (
    direction &&
    start > 0 &&
    Math.sign(points[start].value - points[start - 1].value) === direction &&
    +latest.time - +points[start - 1].time <= 45 * day
  )
    start--;
  const slopes = [];
  if (points.length >= 6 && elapsed >= 60) {
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        slopes.push((30 * (points[j].value - points[i].value)) / ((points[j].time - points[i].time) / day));
      }
    }
  }
  const matched = latest
    ? points.filter(
        (point) =>
          point.date.slice(0, 4) < latest.date.slice(0, 4) &&
          point.date.slice(5, 7) === latest.date.slice(5, 7),
      )
    : [];
  const referenceYears = new Set(matched.map((point) => point.date.slice(0, 4)));
  return {
    observations: points.length,
    processing_method: latest?.method ?? null,
    latest: latest
      ? {
          date: latest.date,
          acquired_at: latest.time.toISOString(),
          processed_at: latest.row.processedAt ?? null,
          value: latest.value,
          coverage: latest.coverage,
          source: latest.row.provider,
        }
      : null,
    change: prior ? { previous_date: prior.date, difference: latest.value - prior.value } : null,
    run:
      points.length - start >= 3
        ? {
            previous_date: points[start].date,
            difference: latest.value - points[start].value,
            images: points.length - start,
          }
        : null,
    median_slope_per_30_days: slopes.length ? median(slopes) : null,
    calendar_reference:
      matched.length >= 6 && referenceYears.size >= 2
        ? {
            minimum: Math.min(...matched.map((point) => point.value)),
            maximum: Math.max(...matched.map((point) => point.value)),
            samples: matched.length,
            years: referenceYears.size,
          }
        : null,
  };
}

function summarizeVegetation(rows) {
  const months = new Map();
  const descriptions = {};
  for (const index of indices) {
    const points = comparableDates(rows, index);
    descriptions[index] = describeSeries(points);
    const groups = Object.groupBy(points, (point) => point.date.slice(0, 7));
    for (const [month, list] of Object.entries(groups)) {
      const entry = months.get(month) ?? { month, ndvi: null, ndmi: null, ndvi_dates: 0, ndmi_dates: 0 };
      const name = index.toLowerCase();
      entry[name + "_dates"] = list.length;
      entry[name] = list.length >= 2 ? median(list.map((point) => point.value)) : null;
      months.set(month, entry);
    }
  }
  return {
    periods: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)),
    series: descriptions,
  };
}

module.exports = { comparableDates, summarizeVegetation };
