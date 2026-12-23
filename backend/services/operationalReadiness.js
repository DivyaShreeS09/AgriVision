const mongoose = require("mongoose");
async function readiness() {
  const database = mongoose.connection.readyState === 1;
  let boundary;
  try {
    const bundle = require("./districtBoundaries").getBundle();
    boundary = bundle
      ? { status: "configured", version: bundle.metadata.version, checksum: bundle.metadata.geojson_sha256 }
      : { status: "unavailable", reason: "Authorized district export not configured" };
  } catch {
    boundary = {
      status: "invalid",
      reason: "Configured official boundary bundle failed integrity validation",
    };
  }
  const ingestion = database
    ? await require("../models/DatasetIngestion").aggregate([
        { $match: { "checkpoint.status": { $in: ["registered", "writing", "blocked"] } } },
        { $group: { _id: "$checkpoint.status", count: { $sum: 1 } } },
      ])
    : [];
  return {
    status: database && boundary.status !== "invalid" ? "ready_with_limitations" : "unavailable",
    database: database ? "connected" : "disconnected",
    district_boundaries: boundary,
    ingestion_recovery: ingestion,
    persistent_provider_cache: {
      storage: "MongoDB",
      slots: 128,
      max_payload_bytes: 67108864,
      private_request_coordinates: "hashed_only",
      stale_science: "withheld",
    },
    process: { memory_rss_bytes: process.memoryUsage().rss, uptime_seconds: Math.floor(process.uptime()) },
    limitations: [
      "Readiness does not establish provider availability, accepted crop models or sustained satellite collection",
      "Cloud backup restoration requires a separately authorized isolated cloud drill",
    ],
  };
}
module.exports = { readiness };
