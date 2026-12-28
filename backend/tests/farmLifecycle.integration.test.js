const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes, randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const origin = "http://localhost:3000";
const database = "agrivision_test_" + randomBytes(8).toString("hex");
process.env.MONGO_URI = (process.env.LIFECYCLE_TEST_MONGO || "mongodb://127.0.0.1:27017/") + database;
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.EMAIL_ENABLED = "false";
process.env.NODE_ENV = "development";
process.env.INTELLIGENCE_API_KEY = randomBytes(32).toString("hex");
const { server } = require("../server");
test("owner-scoped farm lifecycle preserves legacy data, validates units and closes atomically", async (t) => {
  let photoService;
  try {
    const { createServer } = require("node:http");
    const fixture = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nGNgAAKeKPP/DOIzlP6bi/P8BwAeGATGiFr/QgAAAABJRU5ErkJggg==",
      "base64",
    );
    photoService = createServer(async (req, res) => {
      let body = "";
      for await (const chunk of req) body += chunk;
      const input = JSON.parse(body);
      res.setHeader("Content-Type", "application/json");
      if (req.headers["x-intelligence-key"] !== process.env.INTELLIGENCE_API_KEY) {
        res.writeHead(403);
        return res.end("{}");
      }
      if (req.url === "/satellite/process") {
        const stats = { mean: 0.3, median: 0.3, min: 0.2, max: 0.4, valid_pixels: 3, valid_coverage: 0.75 };
        const ring = input.geometry.coordinates[0],
          xs = ring.map((p) => p[0]),
          ys = ring.map((p) => p[1]);
        return res.end(
          JSON.stringify({
            status: "available",
            sensor: "sentinel-2",
            item_id: input.item_id,
            provider: "Isolated raster fixture, not a real observation",
            acquired_at: "2025-11-03T09:00:00Z",
            processed_at: "2025-11-03T09:05:00Z",
            resolution_m: 20,
            valid_coverage: 0.75,
            quality_flags: [],
            collection: "sentinel-2-c1-l2a",
            processing_method: "sentinel-c1-nearest-v3",
            indices: Object.fromEntries(
              ["NDVI", "NDWI", "NDMI", "NDBI", "EVI", "SAVI"].map((n) => [n, stats]),
            ),
            spatial: {
              version: "web-mercator-nearest-v1",
              crs: "EPSG:32644",
              display_crs: "EPSG:3857",
              affine: [20, 0, 500000, 0, -20, 1100000],
              bounds: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
              width: 2,
              height: 2,
              source_width: 10,
              source_height: 10,
              native_band_m: { red: 10, green: 10, blue: 10, nir: 10, swir16: 20 },
              layers: Object.fromEntries(
                ["RGB", "NDVI", "NDMI", "NDWI", "NDBI", "EVI", "SAVI", "QUALITY"].map((n) => [
                  n,
                  fixture.toString("base64"),
                ]),
              ),
            },
          }),
        );
      }
      const bytes = Buffer.from(input.image_base64, "base64");
      if (!bytes.equals(fixture)) {
        res.writeHead(422);
        return res.end(JSON.stringify({ reason: "Invalid isolated photo fixture" }));
      }
      res.end(
        JSON.stringify({
          status: "available",
          sha256: require("crypto").createHash("sha256").update(bytes).digest("hex"),
          media_type: "image/png",
          width: 2,
          height: 2,
        }),
      );
    });
    await new Promise((resolve) => photoService.listen(0, "127.0.0.1", resolve));
    process.env.INTELLIGENCE_URL = "http://127.0.0.1:" + photoService.address().port;
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 4000 });
    await Promise.all([require("../models/FarmPlot").init(), require("../models/FarmSeason").init()]);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = "http://127.0.0.1:" + server.address().port + "/api";
    async function request(path, method = "GET", body, cookie) {
      const res = await fetch(base + path, {
        method,
        headers: {
          Origin: "http://localhost:3000",
          "Content-Type": "application/json",
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const raw = await res.text();
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        data = raw;
      }
      return { status: res.status, data, cookie: res.headers.get("set-cookie")?.split(";")[0] };
    }
    async function account(name, role = "farmer") {
      const r = await request("/users/register", "POST", {
        name,
        role,
        email: name + randomBytes(6).toString("hex") + "@example.test",
        password: randomBytes(16).toString("hex"),
      });
      assert.equal(r.status, 201);
      return r.cookie;
    }
    const owner = await account("Owner"),
      outsider = await account("Other"),
      trader = await account("Buyer", "trader");
    const created = await request(
      "/farms/add",
      "POST",
      {
        farmName: "Existing farm",
        cropType: "Rice",
        location: { lng: 78.001, lat: 10.001 },
        boundaries: [
          [78, 10],
          [78.002, 10],
          [78.002, 10.002],
          [78, 10.002],
        ],
      },
      owner,
    );
    assert.equal(created.status, 201);
    const farm = created.data.data;
    assert.equal(farm.district, undefined, "No invented district for new farms");
    const Farm = require("../models/Farm"),
      Profile = require("../models/CropProfile");
    const original = await Farm.findById(farm._id).lean();
    await Profile.create({
      farmId: farm._id,
      crop: "Rice",
      plantingDate: "2025-11-01",
      stageDurations: [20, 30, 40, 30],
      variety: "Existing variety",
    });
    const originalProfile = await Profile.findOne({ farmId: farm._id }).lean();
    const path = "/farms/" + farm._id + "/lifecycle";
    assert.equal((await request(path, "GET", undefined, outsider)).status, 404);
    assert.equal((await request(path, "GET", undefined, trader)).status, 403);
    const plotBody = {
      requestId: randomUUID(),
      name: "North plot",
      location: { lng: 78.0001, lat: 10.0001 },
      boundaries: [
        [78.0001, 10.0001],
        [78.0009, 10.0001],
        [78.0009, 10.0009],
        [78.0001, 10.0009],
      ],
    };
    const plot = await request(path + "/plots", "POST", plotBody, owner);
    assert.equal(plot.status, 201);
    assert.equal((await request(path + "/plots", "POST", plotBody, owner)).status, 200);
    assert.equal(
      (await request(path + "/plots", "POST", { ...plotBody, name: "Changed" }, owner)).status,
      409,
    );
    assert.equal(
      (
        await request(
          path + "/plots",
          "POST",
          {
            ...plotBody,
            requestId: randomUUID(),
            boundaries: [
              [78, 10],
              [79, 10],
              [79, 11],
              [78, 11],
            ],
          },
          owner,
        )
      ).status,
      400,
    );
    const seasonBody = {
      requestId: randomUUID(),
      name: "Samba 2025",
      plotId: plot.data.data._id,
      startDate: "2025-11-01",
      mode: "intercrop",
      crops: [
        { crop: "Rice", variety: "Farmer variety" },
        { crop: "Black gram", variety: "" },
      ],
    };
    const result = await request(path + "/seasons", "POST", seasonBody, owner);
    assert.equal(result.status, 201);
    const seasonPath = path + "/seasons/" + result.data.data._id;
    assert.equal(
      (
        await request(
          path + "/seasons",
          "POST",
          { ...seasonBody, plotId: new mongoose.Types.ObjectId().toString(), requestId: randomUUID() },
          owner,
        )
      ).status,
      404,
    );
    const event = {
      requestId: randomUUID(),
      kind: "expense",
      date: "2025-11-02",
      amountPaise: 10000,
      costClass: "variable",
      category: "inputs",
      note: "Recorded cost",
    };
    const simultaneous = await Promise.all([
      request(seasonPath + "/events", "POST", event, owner),
      request(seasonPath + "/events", "POST", event, owner),
    ]);
    assert.ok(simultaneous.every((r) => [200, 201].includes(r.status)));
    assert.equal(
      (await request(seasonPath + "/events", "POST", { ...event, amountPaise: 20000 }, owner)).status,
      409,
    );
    assert.equal(
      (
        await request(
          seasonPath + "/events",
          "POST",
          { ...event, requestId: randomUUID(), date: "2099-01-01" },
          owner,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await request(
          seasonPath + "/events",
          "POST",
          { requestId: randomUUID(), kind: "harvest", date: "2025-11-20", quantity: 100, unit: "litre" },
          owner,
        )
      ).status,
      400,
    );
    const zero = await request(
      path + "/seasons",
      "POST",
      {
        requestId: randomUUID(),
        name: "Zero harvest record",
        startDate: "2025-01-01",
        mode: "single_crop",
        crops: [{ crop: "Rice" }],
      },
      owner,
    );
    assert.equal(zero.status, 201);
    const zeroRecord = await request(
      path + "/seasons/" + zero.data.data._id + "/events",
      "POST",
      {
        requestId: randomUUID(),
        kind: "harvest",
        date: "2025-02-01",
        quantity: 0,
        unit: "kg",
        note: "User reports no harvest",
      },
      owner,
    );
    assert.equal(zeroRecord.status, 201);
    assert.equal(zeroRecord.data.data.summary.recordedCostPerKgPaise, null);
    await request(
      seasonPath + "/events",
      "POST",
      {
        requestId: randomUUID(),
        kind: "harvest",
        date: "2025-11-20",
        quantity: 100,
        unit: "kg",
        quality: "Farmer grade A",
      },
      owner,
    );
    await request(
      seasonPath + "/events",
      "POST",
      {
        requestId: randomUUID(),
        kind: "sale",
        date: "2025-11-21",
        quantity: 80,
        unit: "kg",
        amountPaise: 25000,
      },
      owner,
    );
    let season = (await request(seasonPath, "GET", undefined, owner)).data.data;
    assert.equal(season.events.length, 3);
    assert.equal(season.summary.netMarginPaise, null);
    const expenseId = season.events.find((e) => e.kind === "expense")._id;
    const photoPath = seasonPath + "/events/" + expenseId + "/photo";
    const upload = () =>
      fetch(base + photoPath, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "image/png", Cookie: owner },
        body: fixture,
      });
    assert.equal((await upload()).status, 201);
    assert.equal((await upload()).status, 200);
    const storedPhoto = await fetch(base + photoPath, { headers: { Cookie: owner } });
    assert.equal(storedPhoto.status, 200);
    assert.deepEqual(Buffer.from(await storedPhoto.arrayBuffer()), fixture);
    assert.equal((await request(photoPath, "GET", undefined, outsider)).status, 404);
    assert.equal((await request(photoPath)).status, 401);
    const noBinary = (await request(seasonPath, "GET", undefined, owner)).data.data.events.find(
      (e) => e._id === expenseId,
    );
    assert.equal(noBinary.photo, undefined);
    assert.ok(noBinary.photoSha256);
    const Season = require("../models/FarmSeason");
    const extra = await request(
      seasonPath + "/events",
      "POST",
      { requestId: randomUUID(), kind: "activity", date: "2025-11-03", note: "Quota test record" },
      owner,
    );
    assert.equal(extra.status, 201);
    const extraId = extra.data.data.events.at(-1)._id;
    await Season.updateOne({ _id: season._id }, { $set: { photoBytes: 4 * 1024 * 1024 } }); // Explicit isolated quota fixture.
    const fullPhoto = await fetch(base + seasonPath + "/events/" + extraId + "/photo", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "image/png", Cookie: owner },
      body: fixture,
    });
    assert.equal(fullPhoto.status, 409);
    await Season.updateOne({ _id: season._id }, { $set: { photoBytes: fixture.length } });
    const voided = await request(
      seasonPath + "/events/" + expenseId + "/void",
      "POST",
      { reason: "Wrong input invoice" },
      owner,
    );
    assert.equal(voided.status, 200);
    assert.equal(voided.data.data.summary.expensePaise, 0);
    const corrected = await request(
      seasonPath + "/events",
      "POST",
      { ...event, requestId: randomUUID(), amountPaise: 12000 },
      owner,
    );
    assert.equal(corrected.status, 201);
    season = (await request(seasonPath, "GET", undefined, owner)).data.data;
    const close = {
      requestId: randomUUID(),
      revision: season.revision,
      endDate: "2025-11-30",
      expensesComplete: true,
      receiptsComplete: true,
    };
    const race = await Promise.all([
      request(seasonPath + "/close", "POST", close, owner),
      request(
        seasonPath + "/events",
        "POST",
        { requestId: randomUUID(), kind: "activity", date: "2025-11-25", note: "Race record" },
        owner,
      ),
    ]);
    const after = (await request(seasonPath, "GET", undefined, owner)).data.data;
    if (race[0].status === 200) {
      assert.equal(race[1].status, 409);
      assert.equal(after.status, "closed");
    } else {
      assert.equal(race[0].status, 409);
      assert.equal(race[1].status, 201);
      assert.equal(
        (await request(seasonPath + "/close", "POST", { ...close, revision: after.revision }, owner)).status,
        200,
      );
    }
    const closed = (await request(seasonPath, "GET", undefined, owner)).data.data;
    assert.equal(closed.summary.netMarginPaise, 13000);
    const rotation = await request(
      path + "/seasons",
      "POST",
      {
        ...seasonBody,
        requestId: randomUUID(),
        name: "Next rotation",
        startDate: "2026-01-01",
        mode: "single_crop",
        crops: [{ crop: "Black gram", variety: "Farmer entry" }],
        previousSeasonId: closed._id,
      },
      owner,
    );
    assert.equal(rotation.status, 201);
    assert.equal(rotation.data.data.previousSeasonId, closed._id);
    assert.equal(
      (
        await request(
          path + "/seasons",
          "POST",
          {
            ...seasonBody,
            requestId: randomUUID(),
            startDate: "2026-01-01",
            previousSeasonId: zero.data.data._id,
          },
          owner,
        )
      ).status,
      400,
      "Rotation must reference the same plot",
    );
    assert.equal(
      (await request(seasonPath + "/events", "POST", { ...event, requestId: randomUUID() }, owner)).status,
      409,
    );
    assert.equal((await request(seasonPath + "/export?format=json", "GET", undefined, outsider)).status, 404);
    const exported = await request(seasonPath + "/export?language=ta", "GET", undefined, owner);
    assert.equal(exported.status, 200);
    assert.ok(exported.data.includes("பருவம்"));
    assert.ok(exported.data.includes("Wrong input invoice"));
    const { spatialUsedAt, ...preserved } = await Farm.findById(farm._id).lean();
    assert.ok(spatialUsedAt instanceof Date);
    assert.deepEqual(preserved, original);
    assert.deepEqual(await Profile.findOne({ farmId: farm._id }).lean(), originalProfile);
    await t.test(
      "season intelligence isolates ownership, scopes plot evidence and refuses relabeling used geometry",
      async () => {
        assert.equal((await request(seasonPath + "/intelligence", "GET", undefined, outsider)).status, 404);
        const evidence = await request(seasonPath + "/intelligence", "GET", undefined, owner);
        assert.equal(evidence.status, 200);
        assert.equal(evidence.data.data.satellite_reference.scope, "plot_processed_observations");
        assert.equal(evidence.data.data.accounting.receiptPaise, 25000);
        assert.equal(
          (
            await request(
              path + "/boundary",
              "PATCH",
              {
                revision: 0,
                location: { lng: 78.001, lat: 10.001 },
                boundaries: [
                  [78, 10],
                  [78.002, 10],
                  [78.002, 10.002],
                  [78, 10.002],
                ],
              },
              owner,
            )
          ).status,
          409,
        );
        assert.equal(
          (
            await request(
              seasonPath + "/crop-context",
              "PUT",
              { revision: 0, cropIndex: 0, plantingDate: "2025-11-01", stageDurations: [20, 30, 40, 30] },
              owner,
            )
          ).status,
          409,
        );
      },
    );
    await t.test(
      "two plots independently process the same scene with private persistent previews and season isolation",
      async () => {
        const other = await request(
          path + "/plots",
          "POST",
          { ...plotBody, requestId: randomUUID(), name: "Second independent plot" },
          owner,
        );
        assert.equal(other.status, 201);
        const processing = (plotId) => path + "/plots/" + plotId + "/satellite/process";
        const input = {
          sensor: "sentinel-2",
          start_date: "2025-11-01",
          end_date: "2025-11-10",
          max_cloud: 30,
          item_id: "isolated_plot_scene",
        };
        assert.equal((await request(processing(plot.data.data._id), "POST", input, owner)).status, 200);
        assert.equal((await request(processing(other.data.data._id), "POST", input, owner)).status, 200);
        assert.equal((await request(processing(plot.data.data._id), "POST", input, owner)).status, 200);
        const models = require("../models/PlotSatellite");
        assert.equal(await models.Observation.countDocuments({ farmId: farm._id }), 2);
        assert.equal(await require("../models/Observation").countDocuments({ farmId: farm._id }), 0);
        const row = await models.Observation.findOne({ plotId: plot.data.data._id }).lean();
        const artifact = path + "/plots/" + plot.data.data._id + "/satellite/" + row._id + "/NDVI";
        const response = await fetch(base + artifact, { headers: { Cookie: owner } });
        assert.equal(response.status, 200);
        assert.deepEqual(Buffer.from(await response.arrayBuffer()), fixture);
        assert.match(response.headers.get("cache-control"), /no-store/);
        assert.equal((await request(artifact, "GET", undefined, outsider)).status, 404);
        assert.equal(
          (
            await request(
              path + "/plots/" + other.data.data._id + "/satellite/" + row._id + "/NDVI",
              "GET",
              undefined,
              owner,
            )
          ).status,
          404,
        );
        const evidence = (await request(seasonPath + "/intelligence", "GET", undefined, owner)).data.data;
        assert.equal(evidence.satellite_reference.observations.length, 1);
        assert.equal(evidence.satellite_reference.observations[0]._id, String(row._id));
      },
    );
    await t.test(
      "provider snapshots persist across module reload, deduplicate and never disguise failed fresh retrieval",
      async () => {
        const servicePath = require.resolve("../services/providerPersistence");
        let service = require(servicePath),
          calls = 0;
        const body = { latitude: 10.001, longitude: 78.001 },
          fetcher = async () => {
            calls++;
            return {
              status: "available",
              retrieved_at: new Date().toISOString(),
              data: { fixture: "isolated weather" },
            };
          };
        const pair = await Promise.all([
          service.persistentRequest("/weather", body, fetcher),
          service.persistentRequest("/weather", body, fetcher),
        ]);
        assert.equal(calls, 1);
        assert.equal(pair[0].retrieved_at, pair[1].retrieved_at);
        delete require.cache[servicePath];
        service = require(servicePath);
        assert.equal(
          (await service.persistentRequest("/weather", body, fetcher)).persistence.cache_hit,
          true,
        );
        assert.equal(calls, 1);
        const Snapshot = require("../models/ProviderSnapshot");
        await Snapshot.updateMany({}, { $set: { expiresAt: new Date(0) } });
        const failed = await service.persistentRequest("/weather", body, async () => ({
          status: "unavailable",
          reason_code: "provider_rate_limited",
        }));
        assert.equal(failed.status, "partial");
        assert.equal(failed.cache_stale, true);
        assert.equal(failed.retrieved_at, pair[0].retrieved_at);
        const schemaFailure = await service.persistentRequest("/weather", body, async () => ({
          status: "unavailable",
          reason_code: "provider_schema",
        }));
        assert.equal(schemaFailure.status, "unavailable");
        const row = await Snapshot.findOne({ sourceId: "open-meteo", kind: "snapshot" })
          .select("+payload")
          .lean();
        assert.equal(row.failureCode, "provider_schema");
        assert.equal(row.payload.status, "available");
        assert.ok(row.checksum);
        await service.persistentRequest("/soil", { latitude: 10, longitude: 78 }, async () => ({
          status: "unavailable",
          reason_code: "provider_timeout",
        }));
        const firstFailure = await Snapshot.findById("source:soilgrids").lean();
        assert.equal(firstFailure.failureCode, "provider_timeout");
        assert.equal(firstFailure.kind, "source_state");
      },
    );
    await t.test(
      "existing importer manifests deduplicate persistently and cannot approve agricultural training records",
      async () => {
        const { registerManifest } = require("../services/datasetIngestion"),
          bytes = Buffer.from("isolated existing normalized cells"),
          sha = require("node:crypto").createHash("sha256").update(bytes).digest("hex");
        const manifest = {
          source_url: "https://des.tn.gov.in/en/node/18",
          cells_sha256: sha,
          deduplicated_cells: 7,
          license: "Unverified fixture",
          districts: ["madurai"],
          years: [2024],
        };
        const rows = await Promise.all([
          registerManifest("des", manifest, bytes),
          registerManifest("des", manifest, bytes),
        ]);
        assert.equal(String(rows[0]._id), String(rows[1]._id));
        assert.equal(rows[0].recordKind, "extracted_cells");
        assert.equal(rows[0].validationState, "review_only");
        assert.equal(rows[0].permissionStatus, "unverified");
        await assert.rejects(
          registerManifest("des", { ...manifest, cells_sha256: "wrong" }, bytes),
          /checksum/,
        );
        const registry = await request("/intelligence/sources", "GET", undefined, owner);
        assert.equal(registry.status, 200);
        assert.ok(registry.data.data.some((s) => s.id === "des"));
        const saved = await require("../models/DatasetIngestion").findOne({ sourceId: "des" });
        assert.equal(saved.recordCount, 7);
      },
    );
    assert.equal(
      (await request(path, "GET", undefined, owner)).data.data.legacyPlantingProfile.variety,
      "Existing variety",
    );
    await t.test("history uses bounded cursor pages without losing timestamp ties", async () => {
      const Season = require("../models/FarmSeason");
      await Season.insertMany(
        Array.from({ length: 23 }, (_, i) => ({
          farmId: farm._id,
          requestId: randomUUID(),
          name: "Earlier " + i,
          startDate: "2024-01-01",
          areaHa: 1,
          crops: [{ crop: "Rice" }],
        })),
      );
      const first = (await request(path, "GET", undefined, owner)).data.data;
      assert.equal(first.seasons.length, 20);
      assert.ok(first.nextCursor);
      const second = (await request(path + "?before=" + first.nextCursor, "GET", undefined, owner)).data.data;
      assert.equal(second.seasons.length, 6);
      assert.equal(new Set([...first.seasons, ...second.seasons].map((s) => s._id)).size, 26);
    });
    await t.test("concurrent plot allocation cannot exceed the hard farm limit", async () => {
      const Plot = require("../models/FarmPlot");
      const first = await Plot.findById(plot.data.data._id).lean();
      const existingCount = await Plot.countDocuments({ farmId: farm._id });
      await Plot.insertMany(
        Array.from({ length: 199 - existingCount }, (_, i) => ({
          ...first,
          _id: new mongoose.Types.ObjectId(),
          requestId: randomUUID(),
          slot: i + existingCount + 1,
          name: "Isolated plot capacity fixture",
        })),
      );
      const attempts = await Promise.all(
        [0, 1].map((i) =>
          request(
            path + "/plots",
            "POST",
            { ...plotBody, requestId: randomUUID(), name: "Final capacity " + i },
            owner,
          ),
        ),
      );
      assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 409]);
      assert.equal(await Plot.countDocuments({ farmId: farm._id }), 200);
    });
    if (process.env.FOUNDATION_RECOVERY_CONTAINER)
      await t.test(
        "compressed backup restores all season photos, records, provider snapshots and indexes to isolated namespace",
        async () => {
          const { execFile } = require("node:child_process");
          const output = await new Promise((resolve, reject) =>
            execFile(
              process.execPath,
              [
                require("node:path").resolve(__dirname, "../scripts/verify-recovery.js"),
                process.env.FOUNDATION_RECOVERY_CONTAINER,
                database,
              ],
              { timeout: 120000 },
              (err, stdout) => (err ? reject(err) : resolve(stdout)),
            ),
          );
          const result = JSON.parse(output);
          assert.equal(result.status, "passed");
          assert.equal(result.binary_and_indexes, "identical");
          assert.ok(result.collections >= 6);
        },
      );
  } finally {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    if (photoService?.listening) await new Promise((resolve) => photoService.close(resolve));
    if (mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
