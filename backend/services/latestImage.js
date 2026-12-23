// Finds the newest acquisition in which this field itself is clear, from either satellite.
// Tile-wide cloud says little about one field: a 58%-cloud Landsat scene can show it completely.
const Observation = require("../models/Observation");
const { intelligence } = require("./intelligenceService");
const { processSatellite, completedSatelliteItems } = require("./satelliteObservations");
const sensors = ["sentinel-2", "landsat"];
const day = 86400000,
  lookbackDays = 60,
  maxScenes = 16;
const usable = (row) => (row?.valid_coverage ?? 0) >= 0.5;
const running = new Map(),
  checked = new Map();

async function lookForNewer(
  farm,
  { request = intelligence, process = processSatellite, now = new Date() } = {},
) {
  const newest = await Observation.findOne({ farmId: farm.id, validCoverage: { $gte: 0.5 } })
    .sort({ acquiredAt: -1 })
    .select("acquiredAt")
    .lean();
  const from = new Date(Math.max(+now - lookbackDays * day, newest ? +newest.acquiredAt : 0));
  const window = {
    start_date: from.toISOString().slice(0, 10),
    end_date: now.toISOString().slice(0, 10),
    max_cloud: 100,
  };
  const geometry = farm.boundaries.toObject();
  const found = (
    await Promise.all(
      sensors.map(async (sensor) => {
        const data = await request("/satellite/search", { ...window, sensor, geometry }).catch(() => null);
        const rows = (data?.observations || []).filter(
          (row) =>
            typeof row?.item_id === "string" &&
            Date.parse(row.acquired_at) > (newest ? +newest.acquiredAt : +now - lookbackDays * day),
        );
        const saved = new Set(
          await completedSatelliteItems(
            farm.id,
            sensor,
            rows.map((row) => row.item_id),
          ),
        );
        return rows.filter((row) => !saved.has(row.item_id)).map((row) => ({ ...row, sensor }));
      }),
    )
  )
    .flat()
    .sort((a, b) => Date.parse(b.acquired_at) - Date.parse(a.acquired_at))
    .slice(0, maxScenes);
  let processed = 0;
  for (const scene of found) {
    // One unreadable scene must not hide an older clear one.
    const result = await process(farm, { ...window, sensor: scene.sensor, item_id: scene.item_id }).catch(
      () => null,
    );
    if (!result?.indices) continue;
    processed++;
    if (usable(result))
      return { found: true, processed, sensor: scene.sensor, acquired_at: result.acquired_at };
  }
  return { found: false, processed };
}

/** Starts one background look per field, at most hourly. shortcut: per-process memory, move to the database if the API runs on several servers. */
function refreshLatestImage(farm, look = lookForNewer) {
  const id = farm.id;
  if (running.has(id)) return true;
  if (Date.now() - (checked.get(id) || 0) < 3600000 || running.size >= 4) return false;
  const work = look(farm)
    .catch(() => console.warn("Newest-image search failed; it will be retried later"))
    .finally(() => {
      running.delete(id);
      checked.set(id, Date.now());
    });
  running.set(id, work);
  return true;
}
module.exports = { lookForNewer, refreshLatestImage };
