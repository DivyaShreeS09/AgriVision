// Descriptive totals from the farmer's own diary. No carbon or emission claims.
const toCubicMetres = (event, areaHa) =>
  ({ m3: event.quantity, litre: event.quantity / 1000, mm: event.quantity * areaHa * 10 })[event.unit];
function resourceIndicators(season) {
  const events = (season.events || []).filter((e) => !e.voidedAt),
    of = (kind) => events.filter((e) => e.kind === kind),
    kg = (kind) => of(kind).reduce((n, e) => n + (e.quantity || 0), 0);
  const irrigation = of("irrigation"),
    volumes = irrigation.map((e) => toCubicMetres(e, season.areaHa)).filter(Number.isFinite);
  const water = volumes.reduce((a, b) => a + b, 0),
    harvest = kg("harvest"),
    loss = kg("loss"),
    complete = irrigation.length > 0 && volumes.length === irrigation.length;
  return {
    season_id: String(season._id),
    name: season.name,
    start_date: season.startDate,
    status: season.status,
    crops: (season.crops || []).map((c) => c.crop),
    area_ha: season.areaHa,
    irrigation: {
      events: irrigation.length,
      measured_events: volumes.length,
      recorded_m3: volumes.length ? water : null,
      m3_per_ha: complete ? water / season.areaHa : null,
    },
    // Withheld for mixed crops and for partly measured water: the ratio would look better than reality.
    water_productivity_kg_m3:
      complete && water > 0 && harvest > 0 && season.mode !== "intercrop" ? harvest / water : null,
    harvest_kg: harvest,
    yield_kg_ha: harvest > 0 && season.mode !== "intercrop" ? harvest / season.areaHa : null,
    post_harvest_loss: {
      kg: loss,
      percent: harvest > 0 && of("loss").length ? (100 * loss) / harvest : null,
    },
    input_records: of("input").length,
    scouting_records: of("scouting").length,
  };
}
module.exports = { resourceIndicators };
