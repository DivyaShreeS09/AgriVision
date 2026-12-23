const mongoose = require("mongoose");
const Observation = require("../models/Observation");
const SatellitePreview = require("../models/SatellitePreview");

async function checkSpatialOrphans({ after, apply = false } = {}) {
  const filter = after ? { _id: { $gt: after } } : {};
  const rows = await SatellitePreview.find(filter).sort({ _id: 1 }).limit(100).select("_id farmId").lean();
  const parents = await Observation.find({ _id: { $in: rows.map((row) => row._id) } })
    .select("_id farmId")
    .lean();
  const ownerById = new Map(parents.map((row) => [String(row._id), String(row.farmId)]));
  const orphans = rows.filter((row) => ownerById.get(String(row._id)) !== String(row.farmId));
  const removed =
    apply && orphans.length
      ? await SatellitePreview.bulkWrite(
          orphans.map((row) => ({
            deleteOne: { filter: { _id: row._id, farmId: row.farmId } },
          })),
        )
      : null;
  return {
    checked: rows.length,
    orphans: orphans.length,
    removed: removed?.deletedCount ?? 0,
    next: rows.length === 100 ? String(rows.at(-1)._id) : null,
  };
}

async function main() {
  const [cursor, ...extra] = process.argv.slice(2).filter((arg) => arg !== "--apply");
  if (extra.length || (cursor && !/^[a-f\d]{24}$/i.test(cursor)) || !process.env.MONGO_URI)
    throw new Error("Set MONGO_URI and pass an optional ObjectId cursor");
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  try {
    console.log(await checkSpatialOrphans({ after: cursor, apply: process.argv.includes("--apply") }));
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module)
  main().catch(() => {
    console.error("Spatial orphan check failed. Verify an explicit database URI and optional cursor.");
    process.exitCode = 1;
  });

module.exports = { checkSpatialOrphans };
