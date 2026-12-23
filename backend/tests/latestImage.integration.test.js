const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const mongoose = require("mongoose");
const Observation = require("../models/Observation");
const { lookForNewer } = require("../services/latestImage");
const { vegetationAssessment } = require("../services/farmAssessment");

test("Newest clear view is found across satellites, cloud is skipped, and saved scenes are not repeated", async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/agrisphere_test_" + randomBytes(8).toString("hex"), {
    serverSelectionTimeoutMS: 4000,
  });
  try {
    const farmId = new mongoose.Types.ObjectId(),
      now = new Date(),
      ago = (days) => new Date(+now - days * 86400000);
    const farm = { id: String(farmId), boundaries: { toObject: () => ({}) } };
    const save = (itemId, sensor, days, coverage) =>
      Observation.create({
        farmId,
        itemId,
        sensor,
        acquiredAt: ago(days),
        processedAt: now,
        provider: "fixture",
        resolutionM: 20,
        validCoverage: coverage,
        spatialState: "empty",
        result: {
          collection: sensor === "landsat" ? "landsat-c2-l2" : "sentinel-2-c1-l2a",
          processing_method: sensor === "landsat" ? "nearest-per-index-v2" : "sentinel-c1-nearest-v3",
          indices: {
            NDVI: { mean: sensor === "landsat" ? 0.6 : 0.8, valid_coverage: coverage },
            NDMI: { mean: 0.2, valid_coverage: coverage },
          },
        },
      });
    await save("old-clear", "sentinel-2", 25, 1);
    const catalogue = {
        "sentinel-2": [
          ["s-1", 1],
          ["s-6", 6],
        ],
        landsat: [
          ["l-8", 8],
          ["l-16", 16],
        ],
      },
      tried = [];
    const request = async (path, body) => ({
      observations: catalogue[body.sensor].map(([item_id, days]) => ({
        item_id,
        acquired_at: ago(days).toISOString(),
      })),
    });
    const process = async (f, scene) => {
      tried.push(scene.item_id);
      const days = Number(scene.item_id.split("-")[1]),
        coverage = scene.sensor === "landsat" ? 1 : 0;
      if (scene.item_id === "s-6") throw new Error("unreadable");
      await save(scene.item_id, scene.sensor, days, coverage);
      return { indices: {}, valid_coverage: coverage, acquired_at: ago(days).toISOString() };
    };
    const first = await lookForNewer(farm, { request, process, now });
    assert.equal(first.found, true);
    assert.equal(first.sensor, "landsat");
    assert.deepEqual(tried, ["s-1", "s-6", "l-8"]);
    const view = await vegetationAssessment(farmId);
    assert.equal(view.sensor, "landsat");
    assert.equal(view.evidence.ndvi.value, 0.6);
    assert.equal(view.evidence.ndvi.change, null, "different satellites are never compared");
    assert.equal(view.other_sensor.sensor, "sentinel-2");
    assert.equal(view.cloudy_since, 1);
    tried.length = 0;
    await lookForNewer(farm, { request, process, now });
    assert.deepEqual(tried, ["s-6"], "only the unreadable newer scene is retried");
  } finally {
    if (/^agrisphere_test_/.test(mongoose.connection.name)) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
