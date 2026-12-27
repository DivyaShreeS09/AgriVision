const { summarizeVegetation } = require("./vegetationSeries");

const DAY = 86400000;

function satelliteEvidence(rows, sensor = "sentinel-2", now = new Date()) {
  const eligible = (Array.isArray(rows) ? rows : [])
    .filter(
      (row) =>
        row.sensor === sensor &&
        row.acquiredAt &&
        Number.isFinite(Date.parse(row.acquiredAt)) &&
        Date.parse(row.acquiredAt) <= now.getTime(),
    )
    .map((row) => {
      const indices = {};

      for (const name of ["NDVI", "NDMI"]) {
        const stat = row.result?.indices?.[name];
        const coverage = stat?.valid_coverage ?? row.validCoverage;

        if (
          Number.isFinite(stat?.mean) &&
          stat.mean >= -1 &&
          stat.mean <= 1 &&
          Number.isFinite(coverage) &&
          coverage >= 0.5 &&
          coverage <= 1
        ) {
          indices[name] = stat;
        }
      }

      return {
        ...row,
        result: { ...row.result, indices },
      };
    });

  const summary = summarizeVegetation(eligible);

  function describe(name) {
    const series = summary.series[name];
    const latest = series?.latest;

    if (!latest)
      return {
        status: "unavailable",
        reason: "No usable observations for this index.",
      };

    const age = Math.floor((+now - Date.parse(latest.acquired_at)) / DAY);

    const change = series.change;

    const gap = change ? (Date.parse(latest.date) - Date.parse(change.previous_date)) / DAY : null;

    return {
      status: age > 30 ? "stale" : "available",
      date: latest.date,
      acquired_at: latest.acquired_at,
      processed_at: latest.processed_at,
      age_days: age,
      value: latest.value,
      coverage: latest.coverage,
      source: latest.source,
      observations: series.observations,
      processing_method: series.processing_method,
      change: age <= 30 && gap !== null && gap > 0 && gap <= 45 ? { ...change, gap_days: gap } : null,
      run: age <= 30 ? series.run : null,
    };
  }

  const ndvi = describe("NDVI");
  const ndmi = describe("NDMI");

  const available = [ndvi, ndmi].filter((x) => x.status === "available").length;

  return {
    status: available === 2 ? "available" : available ? "partial" : "unavailable",
    sensor,
    ndvi,
    ndmi,
    quality_policy: {
      minimum_coverage: 0.5,
      maximum_age_days: 30,
      maximum_comparison_gap_days: 45,
    },
    limitations: [
      "Satellite indices are indirect environmental indicators.",
      "NDMI is not a direct measurement of root-zone moisture.",
      "NDVI changes can reflect growth, harvest or environmental conditions.",
      "Freshness limits are engineering quality policies.",
    ],
  };
}

function combineEvidence(outlook, satellite) {
  const findings = [...(outlook.findings || [])];

  const moisture = satellite.ndmi;
  const vegetation = satellite.ndvi;

  const waterDeficit = outlook.water?.status === "available" && outlook.water.balance_mm < 0;

  const moistureDecline =
    moisture.status === "available" &&
    moisture.change &&
    Number.isFinite(moisture.change.difference) &&
    moisture.change.difference <= -0.1;

  if (waterDeficit && moistureDecline) {
    findings.unshift({
      category: "combined_water_evidence",
      priority: "field_check",
      title: "Check field moisture",
      explanation:
        "Recent satellite moisture indicators decreased and forecast rainfall is below estimated crop water loss. Check actual soil moisture, irrigation and crop condition.",
      evidence: {
        ndmi_change: moisture.change.difference,
        observation_date: moisture.date,
        forecast_balance_mm: outlook.water.balance_mm,
      },
    });
  }

  if (vegetation.status === "available" && vegetation.change) {
    findings.push({
      category: "vegetation_change",
      title: "Recent vegetation change",
      explanation:
        "Compare the observed vegetation change with crop development and recent field activities.",
      evidence: {
        date: vegetation.date,
        difference: vegetation.change.difference,
      },
    });
  }

  if (moisture.status === "stale" || vegetation.status === "stale") {
    findings.push({
      category: "data_quality",
      title: "New satellite observations needed",
      explanation: "Older satellite observations are excluded from current combined environmental findings.",
    });
  }

  const available = [
    outlook.temperature,
    outlook.water,
    outlook.growth,
    satellite.ndvi,
    satellite.ndmi,
  ].filter((x) => x?.status === "available").length;

  return {
    ...outlook,
    status: available === 5 ? "available" : available ? "partial" : "unavailable",
    satellite,
    findings,
    limitations: [...(outlook.limitations || []), ...satellite.limitations],
  };
}

module.exports = { satelliteEvidence, combineEvidence };
