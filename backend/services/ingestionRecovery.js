const Journal = require("../models/DatasetIngestion"),
  Snapshot = require("../models/ProviderSnapshot"),
  { createHash } = require("node:crypto");
async function recoverIngestions() {
  const rows = await Journal.find({
    sourceId: "agmarknet",
    "checkpoint.status": { $in: ["registered", "writing"] },
    "checkpoint.cache_request_hash": { $exists: true },
  })
    .sort({ updatedAt: 1 })
    .limit(5)
    .lean();
  let completed = 0,
    blocked = 0;
  for (const row of rows) {
    const cached = await Snapshot.findOne({
      _id: row.checkpoint.cache_request_hash,
      sourceId: "agmarknet",
      kind: "snapshot",
    })
      .select("+payload")
      .lean();
    if (
      !cached ||
      cached.checksum !== row.checkpoint.cache_payload_checksum ||
      createHash("sha256").update(JSON.stringify(cached.payload)).digest("hex") !== cached.checksum
    ) {
      await Journal.updateOne(
        { _id: row._id },
        {
          $set: {
            "checkpoint.status": "blocked",
            "checkpoint.reason":
              "Exact validated provider snapshot no longer available; do not substitute a newer or fabricated report",
          },
        },
      );
      blocked++;
      continue;
    }
    // Replay original validated historical records, not a fresh-provider claim.
    await require("./commodityStorage").storeCommodityPage(
      { ...cached.payload, persistence: { request_hash: cached._id, checksum: cached.checksum } },
      row.checkpoint.scope,
    );
    completed++;
  }
  return { completed, blocked };
}
function startIngestionRecovery() {
  let active,
    stopped = false;
  const tick = () => {
    if (!stopped && !active)
      active = recoverIngestions()
        .catch(() => console.error("Saved ingestion recovery temporarily unavailable"))
        .finally(() => {
          active = null;
        });
  };
  const timer = setInterval(tick, 60000);
  timer.unref();
  tick();
  return () => {
    stopped = true;
    clearInterval(timer);
    return active;
  };
}
module.exports = { recoverIngestions, startIngestionRecovery };
