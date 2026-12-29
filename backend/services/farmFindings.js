// Turns checked evidence into findings and field checks. It never adds a measurement of its own.
const finite = (value) => typeof value === "number" && Number.isFinite(value);

function buildFindings(weather, soil, vegetation, market, cropWater, cropDevelopment, labPh = null) {
  const findings = [];

  function add(category, title, explanation, evidence) {
    findings.push({
      category,
      title,
      explanation,
      evidence: {
        ...evidence,
        source: evidence.source || null,
        timestamp: evidence.timestamp || null,
      },
    });
  }

  if (weather.status === "available") {
    if (finite(weather.reference_balance_mm)) {
      const balance = weather.reference_balance_mm;

      add(
        "water",
        balance < 0
          ? "Rainfall may not cover reference water loss"
          : "Forecast rainfall meets or exceeds reference water loss",
        "Check field moisture and irrigation records. This balance does not calculate crop-specific irrigation requirements.",
        {
          source: weather.source,
          timestamp: weather.retrieved_at,
          rainfall_mm: weather.rainfall_mm,
          reference_et_mm: weather.reference_et_mm,
          balance_mm: balance,
          start: weather.period_start,
          end: weather.period_end,
        },
      );
    }

    const humidity = weather.current?.relative_humidity_2m;

    if (finite(humidity) && humidity >= 90) {
      add(
        "weather",
        "High modeled atmospheric humidity",
        "Check leaf wetness and visible crop symptoms. Humidity alone does not establish disease.",
        {
          source: weather.source,
          timestamp: weather.current?.time || weather.retrieved_at,
          timezone: weather.calendar_timezone,
          humidity_percent: humidity,
        },
      );
    }
  }

  if (["available", "partial"].includes(soil.status)) {
    const ph = soil.properties.find((p) => p.property === "phh2o" && finite(p.mean));

    // A current laboratory result makes the regional pH estimate irrelevant for this field.
    if (ph && !finite(labPh)) {
      add(
        "soil",
        "Estimated surface soil pH: " + ph.mean,
        "Use a field soil test before changing fertilizer or soil amendments. Regional estimates may differ from the actual field.",
        {
          source: soil.source,
          timestamp: soil.retrieved_at,
          depth: ph.depth,
          mean: ph.mean,
          lower: ph["Q0.05"],
          upper: ph["Q0.95"],
        },
      );
    }

    if (soil.texture?.status === "available") {
      add(
        "soil",
        "Estimated soil texture: " + soil.texture.class,
        "Inspect field drainage and root-zone conditions. Surface texture alone does not determine irrigation needs.",
        { source: soil.source, timestamp: soil.retrieved_at, depth: soil.texture.depth },
      );
    }
  }

  const moisture = vegetation.evidence?.ndmi;
  const greenness = vegetation.evidence?.ndvi;
  const seasonalGreenness = vegetation.series?.NDVI?.calendar_reference;
  if (
    greenness?.status === "available" &&
    finite(greenness.value) &&
    finite(seasonalGreenness?.minimum) &&
    greenness.value < seasonalGreenness.minimum
  ) {
    add(
      "vegetation",
      "Satellite greenness is below the recorded same-month range",
      "Inspect the field and check planting, harvest and canopy changes. A lower vegetation index does not identify a cause. Review again after the next usable image.",
      {
        source: vegetation.source,
        timestamp: greenness.acquired_at || greenness.date,
        ndvi: greenness.value,
        coverage: greenness.coverage,
        calendar_month: greenness.date?.slice(5, 7),
        historical_minimum: seasonalGreenness.minimum,
        historical_maximum: seasonalGreenness.maximum,
        historical_dates: seasonalGreenness.samples,
        historical_years: seasonalGreenness.years,
        criteria_url:
          "https://www.usgs.gov/special-topics/remote-sensing-phenology/science/ndvi-foundation-remote-sensing-phenology",
      },
    );
  }

  if (
    moisture?.status === "available" &&
    finite(moisture.change?.difference) &&
    moisture.change.difference <= -0.1
  ) {
    add(
      "vegetation",
      "Satellite moisture index has declined",
      "Inspect recent field conditions and irrigation records. Crop development and field operations may also explain the change.",
      {
        source: vegetation.source,
        timestamp: moisture.acquired_at || moisture.date,
        change: moisture.change.difference,
        latest: { date: moisture.date, value: moisture.value, coverage: moisture.coverage },
        previous: moisture.change.previous_date,
      },
    );
  }

  if (market.status === "available") {
    const reports = (market.comparable_groups || [])
      .slice(0, 4)
      .flat()
      .slice(0, 12)
      .map((row) => [row.market, row.variety, row.grade, row.modal_price_per_kg])
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    add(
      "market",
      "Recent market reports are available",
      "Compare markets for the same variety and grade. Confirm actual selling prices and transport costs before arranging a sale.",
      {
        source: market.source,
        timestamp: market.report_date,
        provider_retrieved_at: market.provider_retrieved_at,
        unit: "INR/kg",
        reports,
      },
    );
  }

  if (cropDevelopment?.stage) {
    add(
      "crop",
      "Estimated crop stage",
      "Use the planting date as a guide and check the actual crop stage in the field.",
      {
        source: "Farmer-confirmed planting profile",
        timestamp: cropDevelopment.profile_updated_at,
        planting_date: cropDevelopment.planting_date,
        stage: cropDevelopment.stage,
        stage_start: cropDevelopment.stage_start,
        stage_end: cropDevelopment.stage_end,
      },
    );
  }

  if (cropWater?.status === "available") {
    add(
      "water",
      "Crop water estimate",
      "Compare rain with estimated crop water use, then check field moisture and irrigation records.",
      {
        source: cropWater.source,
        timestamp: weather.retrieved_at,
        weather_source: weather.source,
        rainfall_minus_crop_et_mm: cropWater.rainfall_minus_crop_et_mm,
        covered_days: cropWater.covered_days,
        start: cropWater.period_start,
        end: cropWater.period_end,
      },
    );

    if (
      weather.status === "available" &&
      cropWater.period_start === weather.period_start &&
      cropWater.period_end === weather.period_end &&
      finite(cropWater.rainfall_minus_crop_et_mm) &&
      finite(weather.reference_balance_mm) &&
      cropWater.rainfall_minus_crop_et_mm * weather.reference_balance_mm < 0
    ) {
      add(
        "water",
        "The water estimates point in different directions",
        "Reference water loss and crop-specific water use can differ. Check field moisture and irrigation records before acting.",
        {
          source: cropWater.source,
          timestamp: weather.retrieved_at,
          reference_balance_mm: weather.reference_balance_mm,
          crop_balance_mm: cropWater.rainfall_minus_crop_et_mm,
        },
      );
    }
  }

  return findings;
}

module.exports = { buildFindings };
