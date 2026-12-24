const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { fork } = require("node:child_process");
const { createServer } = require("node:http");
const { randomBytes } = require("node:crypto");
const mongoose = require("mongoose");
const Farm = require("../models/Farm");
const Collection = require("../models/SatelliteCollection");
const Observation = require("../models/Observation");
const Preview = require("../models/SatellitePreview");
const { collectNext } = require("../services/satelliteCollection");
const { layerNames } = require("../services/satelliteObservations");
const { checkSpatialOrphans } = require("../scripts/check-spatial-orphans");

test(
  "Collector repairs an interrupted historical preview and keeps a multi-day schedule",
  { timeout: 30000 },
  async () => {
    const name = "agrivision_test_" + randomBytes(8).toString("hex");
    const uri = "mongodb://127.0.0.1:27017/" + name;
    // Midday, because a repair that crosses UTC midnight rightly triggers an early catch-up scan.
    const now = new Date(new Date().setUTCHours(12, 0, 0, 0));
    const day = 86400000;
    const acquired = new Date(+now - 3 * day).toISOString();
    const item = "historical-repair";
    const png =
      "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nGNgAAKeKPP/DOIzlP6bi/P8BwAeGATGiFr/QgAAAABJRU5ErkJggg==";
    const stats = { mean: 0.3, median: 0.3, min: 0.2, max: 0.4, valid_pixels: 3, valid_coverage: 1 };
    const science = {
      status: "available",
      item_id: item,
      sensor: "sentinel-2",
      provider: "Recovery fixture",
      collection: "sentinel-2-c1-l2a",
      processing_method: "sentinel-c1-nearest-v3",
      acquired_at: acquired,
      resolution_m: 20,
      valid_coverage: 1,
      quality_flags: [],
      indices: Object.fromEntries(layerNames.slice(1, -1).map((layer) => [layer, stats])),
      spatial: {
        version: "web-mercator-nearest-v1",
        crs: "EPSG:32644",
        affine: [20, 0, 500000, 0, -20, 1000000],
        display_crs: "EPSG:3857",
        bounds: [78, 9, 78.001, 9.001],
        width: 2,
        height: 2,
        source_width: 2,
        source_height: 2,
        native_band_m: { red: 10, green: 10, blue: 10, nir: 10, swir16: 20 },
        layers: Object.fromEntries(layerNames.map((layer) => [layer, png])),
      },
    };
    let attempts = 0;
    let omitPreview = false;
    const windows = [];
    const provider = createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const input = JSON.parse(Buffer.concat(chunks));
      res.setHeader("Content-Type", "application/json");
      if (req.url === "/satellite/search") {
        windows.push(input.end_date);
        return res.end(
          JSON.stringify({ observations: [{ item_id: item }, { item_id: item }], truncated: false }),
        );
      }
      const { spatial, ...metadata } = science;
      res.end(
        JSON.stringify({
          ...metadata,
          processed_at: new Date(+now + ++attempts * 1000).toISOString(),
          ...(omitPreview ? {} : { spatial }),
        }),
      );
    });
    const previous = process.env.INTELLIGENCE_URL;
    let worker;
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 4000 });
      await new Promise((resolve) => provider.listen(0, "127.0.0.1", resolve));
      process.env.INTELLIGENCE_URL = "http://127.0.0.1:" + provider.address().port;
      const farm = await Farm.create({
        farmerId: new mongoose.Types.ObjectId(),
        farmName: "Repair fixture",
        cropType: "Rice",
        district: "Madurai",
        districtSource: "user_entered",
        area: 1,
        areaSource: "boundary_geodesic_estimate",
        location: { type: "Point", coordinates: [78, 9] },
        boundaries: {
          type: "Polygon",
          coordinates: [
            [
              [78, 9],
              [78.001, 9],
              [78, 9.001],
              [78, 9],
            ],
          ],
        },
      });
      const identity = { farmId: farm._id, sensor: science.sensor, itemId: item };
      const old = await Observation.create({
        ...identity,
        acquiredAt: acquired,
        processedAt: acquired,
        provider: science.provider,
        resolutionM: 20,
        validCoverage: 1,
        result: {
          collection: science.collection,
          processing_method: science.processing_method,
          indices: science.indices,
        },
      });
      await Collection.create({
        farmId: farm._id,
        enabled: true,
        sensor: science.sensor,
        collectionVersion: "sentinel-2-c1-l2a",
        nextAt: now,
        historyCompleted: true,
      });
      assert.equal(await collectNext(now), true);
      const discovered = await Collection.findOne({ farmId: farm._id });
      assert.deepEqual(discovered.pending, [item]);
      assert.equal(+discovered.lastAttemptAt, +now);
      assert.ok(discovered.lastCatalogueAt instanceof Date);

      const crashedAt = new Date(+now + 60000);
      worker = fork(require.resolve("./fixtures/interrupted-collector.cjs"), [crashedAt.toISOString()], {
        env: { ...process.env, MONGO_URI: uri },
        stdio: ["ignore", "ignore", "ignore", "ipc"],
      });
      const [marker] = await once(worker, "message", { signal: AbortSignal.timeout(7000) });
      assert.equal(marker, "preview-write");
      const killed = once(worker, "exit");
      worker.kill();
      await killed;
      assert.equal(await Preview.countDocuments(), 0);
      const partial = await Observation.findById(old._id);
      assert.equal(partial.spatialState, "expected");
      assert.equal(await collectNext(new Date(+crashedAt + 119000)), false);

      omitPreview = true;
      assert.equal(await collectNext(new Date(+crashedAt + 120000)), true);
      const failed = await Collection.findOne({ farmId: farm._id });
      assert.equal(failed.failures, 1);
      assert.match(failed.lastError, /retry scheduled/);
      assert.equal(+(await Observation.findById(old._id)).processedAt, +partial.processedAt);
      omitPreview = false;
      const recoveredAt = new Date(+crashedAt + 240000);
      assert.equal(
        (await Promise.all([collectNext(recoveredAt), collectNext(recoveredAt)])).filter(Boolean).length,
        1,
      );
      const collection = await Collection.findOne({ farmId: farm._id });
      assert.equal(collection.pending.length, 0);
      assert.equal(collection.totalProcessed, 1);
      assert.equal(collection.failures, 0);
      assert.equal(+collection.lastAttemptAt, +recoveredAt);
      assert.equal(await Observation.countDocuments(identity), 1);
      const preview = await Preview.findById(old._id).select("+layers");
      assert.deepEqual(Buffer.from(preview.layers.get("NDVI")), Buffer.from(png, "base64"));
      assert.equal(+preview.processedAt, +(await Observation.findById(old._id)).processedAt);
      assert.equal((await checkSpatialOrphans({ apply: true })).removed, 0);
      assert.equal(await collectNext(new Date(+recoveredAt + day - 1)), false);
      for (let step = 1; step <= 3; step++) {
        assert.equal(await collectNext(new Date(+recoveredAt + step * day)), true);
        assert.equal((await Collection.findOne({ farmId: farm._id })).pending.length, 0);
      }
      const evidence = await Collection.findOne({ farmId: farm._id });
      assert.deepEqual(
        evidence.successfulDailyScans.slice(-3).map(Number),
        [1, 2, 3].map((step) => +recoveredAt + step * day),
      );
      assert.equal(attempts, 3);
      assert.equal(new Set(windows).size, 4);
      assert.equal(await Preview.countDocuments(), 1);
    } finally {
      if (worker?.exitCode === null && worker.signalCode === null) worker.kill();
      if (previous === undefined) delete process.env.INTELLIGENCE_URL;
      else process.env.INTELLIGENCE_URL = previous;
      if (provider.listening) await new Promise((resolve) => provider.close(resolve));
      try {
        if (mongoose.connection.name === name) await mongoose.connection.dropDatabase();
      } finally {
        await mongoose.disconnect();
      }
    }
  },
);
