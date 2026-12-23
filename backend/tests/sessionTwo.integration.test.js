const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { randomBytes, randomUUID, createHash } = require("node:crypto"),
  mongoose = require("mongoose");
const database = "agrisphere_test_" + randomBytes(8).toString("hex");
process.env.MONGO_URI = (process.env.LIFECYCLE_TEST_MONGO || "mongodb://127.0.0.1:27017/") + database;
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.NODE_ENV = "development";
process.env.EMAIL_ENABLED = "false";
const { server } = require("../server");
test(
  "Session2 integrated records, authenticated devices and consented crop reviews",
  { timeout: 30000 },
  async (t) => {
    try {
      await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 4000 });
      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      const base = "http://127.0.0.1:" + server.address().port + "/api";
      async function request(path, method = "GET", body, cookie, headers = {}) {
        const r = await fetch(base + path, {
          method,
          headers: {
            "Content-Type": "application/json",
            Origin: "http://localhost:3000",
            ...(cookie ? { Cookie: cookie } : {}),
            ...headers,
          },
          body: body ? JSON.stringify(body) : undefined,
        });
        const raw = await r.text();
        let data;
        try {
          data = JSON.parse(raw);
        } catch {
          data = raw;
        }
        return { status: r.status, data, cookie: r.headers.get("set-cookie")?.split(";")[0] };
      }
      async function account(name, role = "farmer") {
        const email = name + randomBytes(6).toString("hex") + "@example.test",
          r = await request("/users/register", "POST", {
            name,
            email,
            role,
            password: randomBytes(16).toString("hex"),
          });
        assert.equal(r.status, 201);
        const user = await require("../models/User").findOne({ email }).lean();
        return { cookie: r.cookie, id: String(user._id) };
      }
      const owner = await account("Owner"),
        outsider = await account("Other"),
        reviewer = await account("Staff");
      await require("../models/User").updateOne({ _id: reviewer.id }, { $set: { role: "admin" } }); // Isolated staff fixture, not real credentials/professional verification.
      const created = await request(
        "/farms/add",
        "POST",
        {
          farmName: "Session2 isolated fixture",
          cropType: "Rice",
          district: "Madurai",
          location: { lng: 78.001, lat: 10.001 },
          boundaries: [
            [78, 10],
            [78.002, 10],
            [78.002, 10.002],
            [78, 10.002],
          ],
        },
        owner.cookie,
      );
      assert.equal(created.status, 201);
      const farm = created.data.data,
        today = require("../services/localDates").indianDate();
      await t.test(
        "actual ingestion workflow journals normalized pages and preserves provider retrieval across deduplication",
        async () => {
          const retrieved = new Date(Date.now() - 600000).toISOString(),
            row = {
              state: "Tamil Nadu",
              district: "Madurai",
              market: "Isolated fixture market",
              commodity: "Rice",
              variety: "Common",
              grade: "FAQ",
              observed_date: today,
              min_price: 100,
              modal_price: 200,
              max_price: 300,
            };
          const upstream = {
            status: "available",
            unit: "INR/quintal",
            source_url: "https://example.test/fixture",
            source: "Controlled fixture, not live market evidence",
            provider_retrieved_at: retrieved,
            license: "Fixture only",
            records: [row],
            next_offset: null,
          };
          const cached = await require("../services/providerPersistence").persistentRequest(
            "/commodity?state=Tamil+Nadu",
            undefined,
            async () => upstream,
          );
          const store = require("../services/commodityStorage").storeCommodityPage;
          await store(cached, { state: "Tamil Nadu" });
          await store(cached, { state: "Tamil Nadu" });
          const saved = await require("../models/CommodityPrice").findOne().lean();
          assert.equal(+saved.retrievedAt, +new Date(retrieved));
          assert.ok(saved.persistedAt > saved.retrievedAt);
          assert.ok(saved.ingestionId);
          const journals = await require("../models/DatasetIngestion").find({ sourceId: "agmarknet" }).lean();
          assert.equal(journals.length, 1);
          assert.equal(journals[0].checkpoint.status, "complete");
          assert.equal(journals[0].recordCount, 1);
          assert.equal(journals[0].permissionStatus, "unverified");
          const Journal = require("../models/DatasetIngestion");
          await Journal.updateOne({ _id: journals[0]._id }, { $set: { "checkpoint.status": "writing" } });
          await require("../models/CommodityPrice").deleteOne({ _id: saved._id }); // Isolated partial-write interruption fixture only.
          assert.equal((await require("../services/ingestionRecovery").recoverIngestions()).completed, 1);
          assert.equal(await require("../models/CommodityPrice").countDocuments(), 1);
          await Journal.updateOne({ _id: journals[0]._id }, { $set: { "checkpoint.status": "writing" } });
          await require("../models/ProviderSnapshot").updateOne(
            { _id: cached.persistence.request_hash },
            { $set: { checksum: "changed_fixture_digest" } },
          );
          assert.equal(
            (await require("../services/ingestionRecovery").recoverIngestions()).blocked,
            1,
            "An altered/newer source must not replace the original snapshot",
          );
        },
      );
      await t.test(
        "persistent provider requests enforce their concurrency ceiling without bypass fetches",
        async () => {
          const { persistentRequest } = require("../services/providerPersistence");
          let release,
            calls = 0;
          const gate = new Promise((resolve) => {
            release = resolve;
          });
          const fetcher = async () => {
            calls++;
            await gate;
            return {
              status: "unavailable",
              reason_code: "provider_schema",
              reason: "Controlled capacity fixture",
            };
          };
          const pending = Array.from({ length: 32 }, (_, index) =>
            persistentRequest(
              "/commodity?state=Tamil+Nadu&district=CapacityFixture" + index,
              undefined,
              fetcher,
            ),
          );
          try {
            const blocked = await persistentRequest(
              "/commodity?state=Tamil+Nadu&district=CapacityOverflow",
              undefined,
              fetcher,
            );
            assert.equal(blocked.reason_code, "service_capacity");
          } finally {
            release();
            await Promise.all(pending);
          }
          assert.equal(calls, 32);
        },
      );
      await t.test(
        "sensor credentials, bounded offline ingestion, duplicates, rotation and ownership work together",
        async () => {
          const registered = await request(
            `/sensors/${farm._id}/devices`,
            "POST",
            {
              name: "Isolated temperature fixture",
              quantity: "temperature",
              calibration: {
                method: "Fixture only",
                reference: "Not a physical instrument",
                calibratedAt: today,
              },
            },
            owner.cookie,
          );
          assert.equal(registered.status, 201);
          let key = registered.data.data.key;
          const device = registered.data.data.device;
          assert.equal(device.keyHash, undefined);
          const input = {
            deviceId: device._id,
            readings: [
              {
                sampleId: "offline_sample_1",
                observedAt: new Date(Date.now() - 86400000).toISOString(),
                value: 25,
              },
            ],
          };
          assert.equal((await request("/sensors/measurements", "POST", input)).status, 401);
          const first = await request("/sensors/measurements", "POST", input, undefined, {
            "X-Device-Key": key,
          });
          assert.equal(first.status, 200);
          assert.equal(
            (await request("/sensors/measurements", "POST", input, undefined, { "X-Device-Key": key })).data
              .data.accepted[0].duplicate,
            true,
          );
          assert.equal(
            (
              await request(
                "/sensors/measurements",
                "POST",
                { ...input, readings: [{ ...input.readings[0], value: 26 }] },
                undefined,
                { "X-Device-Key": key },
              )
            ).status,
            409,
          );
          assert.equal(
            (
              await request(
                "/sensors/measurements",
                "POST",
                {
                  ...input,
                  readings: [
                    {
                      ...input.readings[0],
                      sampleId: "future",
                      observedAt: new Date(Date.now() + 86400000).toISOString(),
                    },
                  ],
                },
                undefined,
                { "X-Device-Key": key },
              )
            ).status,
            422,
          );
          assert.equal(
            (await request(`/sensors/${farm._id}`, "GET", undefined, outsider.cookie)).status,
            404,
          );
          const rotated = await request(
            `/sensors/${farm._id}/devices/${device._id}/rotate`,
            "POST",
            {},
            owner.cookie,
          );
          assert.equal(rotated.status, 200);
          const old = key;
          key = rotated.data.data.key;
          assert.equal(
            (await request("/sensors/measurements", "POST", input, undefined, { "X-Device-Key": old }))
              .status,
            401,
          );
          assert.equal(
            (await request("/sensors/measurements", "POST", input, undefined, { "X-Device-Key": key }))
              .status,
            200,
          );
          const { Device } = require("../models/FieldSensor"),
            reserve = Device.findOneAndUpdate;
          const replacement = randomBytes(32).toString("hex");
          Device.findOneAndUpdate = async function (filter, ...args) {
            await Device.updateOne(
              { _id: device._id },
              { $set: { keyHash: createHash("sha256").update(replacement).digest("hex") } },
            );
            return reserve.call(this, filter, ...args);
          };
          try {
            assert.equal(
              (
                await request(
                  "/sensors/measurements",
                  "POST",
                  { ...input, readings: [{ ...input.readings[0], sampleId: "rotation_race" }] },
                  undefined,
                  { "X-Device-Key": key },
                )
              ).status,
              409,
            );
          } finally {
            Device.findOneAndUpdate = reserve;
            key = replacement;
          }
          await request(`/sensors/${farm._id}/devices/${device._id}/revoke`, "POST", {}, owner.cookie);
          assert.equal(
            (await request("/sensors/measurements", "POST", input, undefined, { "X-Device-Key": key }))
              .status,
            401,
          );
          assert.equal(await require("../models/FieldSensor").Measurement.countDocuments(), 1);
        },
      );
      const bytes = Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nGNgAAKeKPP/DOIzlP6bi/P8BwAeGATGiFr/QgAAAABJRU5ErkJggg==",
          "base64",
        ),
        eventId = new mongoose.Types.ObjectId();
      const season = await require("../models/FarmSeason").create({
        farmId: farm._id,
        requestId: randomUUID(),
        name: "Isolated season fixture",
        startDate: today,
        mode: "single_crop",
        crops: [{ crop: "Rice" }],
        areaHa: 1,
        events: [
          {
            _id: eventId,
            requestId: randomUUID(),
            kind: "harvest",
            date: today,
            quantity: 0,
            unit: "kg",
            note: "Isolated zero-harvest fixture",
            recordedAt: new Date(),
            photo: bytes,
            photoSha256: createHash("sha256").update(bytes).digest("hex"),
            photoMime: "image/png",
          },
        ],
      });
      await t.test(
        "crop case privacy, staff consent, original photograph and revocation are enforced",
        async () => {
          const body = {
            requestId: randomUUID(),
            farmId: farm._id,
            crop: "Rice",
            symptoms: {
              startedDate: today,
              parts: ["leaf"],
              signs: ["discoloration"],
              distribution: "unknown",
              description: "Isolated symptom fixture, not a diagnosis",
            },
            photoRef: { seasonId: String(season._id), eventId: String(eventId) },
          };
          const createdCase = await request("/crop-cases", "POST", body, owner.cookie);
          assert.equal(createdCase.status, 201);
          const c = createdCase.data.data,
            p = "/crop-cases/" + c._id;
          assert.equal((await request(p + "/photo", "GET", undefined, reviewer.cookie)).status, 404);
          assert.equal(
            (
              await request(
                p + "/sharing",
                "PUT",
                { revision: 0, consent: true, reviewerId: outsider.id },
                owner.cookie,
              )
            ).status,
            422,
          );
          assert.equal(
            (
              await request(
                p + "/sharing",
                "PUT",
                { revision: 0, consent: true, reviewerId: reviewer.id },
                owner.cookie,
              )
            ).status,
            200,
          );
          const image = await fetch(base + p + "/photo", { headers: { Cookie: reviewer.cookie } });
          assert.equal(image.status, 200);
          assert.deepEqual(Buffer.from(await image.arrayBuffer()), bytes);
          assert.match(image.headers.get("cache-control"), /no-store/);
          const review = {
            requestId: randomUUID(),
            revision: 1,
            kind: "review",
            note: "Fixture staff requests laboratory confirmation; not a validated diagnosis",
            disposition: "laboratory_referral",
          };
          assert.equal((await request(p + "/events", "POST", review, reviewer.cookie)).status, 200);
          assert.equal((await request(p + "/events", "POST", review, reviewer.cookie)).status, 200);
          const stored = await require("../models/CropCase").findById(c._id).lean();
          await require("../models/CropCase").updateOne(
            { _id: c._id },
            {
              $set: {
                events: [
                  ...stored.events,
                  ...Array.from({ length: 100 - stored.events.length }, () => ({
                    id: randomUUID(),
                    kind: "isolated_history_capacity_fixture",
                    at: new Date(),
                  })),
                ],
              },
            },
          );
          assert.equal(
            (await request(p + "/sharing", "PUT", { revision: 2, consent: false }, owner.cookie)).status,
            200,
            "Sharing must remain revocable even at history capacity",
          );
          assert.equal((await request(p + "/photo", "GET", undefined, reviewer.cookie)).status, 404);
        },
      );
      await t.test(
        "accepted plan actions link genuine stored record values without inventing outcomes",
        async () => {
          const actionId = randomBytes(12).toString("hex"),
            revision = "a".repeat(64),
            Twin = require("../models/FarmTwin");
          await Twin.create({
            _id: farm._id,
            plan: {
              revision,
              publishedAt: new Date(Date.now() - 1000),
              actions: [{ id: actionId, status: "accepted", title: "Fixture field check" }],
            },
          });
          const body = {
              requestId: randomUUID(),
              revision,
              actionId,
              seasonId: String(season._id),
              eventId: String(eventId),
            },
            p = "/intelligence/" + farm._id + "/twin/outcomes";
          const result = await request(p, "POST", body, owner.cookie);
          assert.equal(result.status, 200);
          assert.equal(result.data.data.outcomes[0].metrics.harvest_kg, 0);
          assert.equal((await request(p, "POST", body, owner.cookie)).data.data.outcomes.length, 1);
          assert.equal((await request(p, "POST", body, outsider.cookie)).status, 404);
          assert.equal(
            (
              await request(
                p,
                "POST",
                { ...body, seasonId: String(new mongoose.Types.ObjectId()) },
                owner.cookie,
              )
            ).status,
            409,
          );
        },
      );
      await t.test(
        "cooperative planning requires both parties, hides prices, preserves inventory and traces cancellation",
        async () => {
          const buyer = await account("Buyer", "trader");
          const room = await request(
            "/action-rooms/create",
            "POST",
            {
              title: "Isolated cooperative fixture",
              startTime: new Date().toISOString(),
              participants: [buyer.id, outsider.id],
            },
            owner.cookie,
          );
          assert.equal(room.status, 201);
          const roomId = room.data.data._id;
          const listing = await request(
            "/marketplace/create",
            "POST",
            { farmId: farm._id, cropName: "Rice", quantity: 100, qualityGrade: "A", pricePerUnit: 10 },
            owner.cookie,
          );
          assert.equal(listing.status, 201);
          const listingId = listing.data.data._id;
          const reservation = await request(
            "/marketplace/buy",
            "POST",
            { listingId, quantityToBuy: 20, requestId: randomUUID() },
            buyer.cookie,
          );
          assert.equal(reservation.status, 201);
          const orderId = reservation.data.data._id;
          assert.equal(
            (
              await request(
                "/marketplace/orders/" + orderId + "/inspection",
                "POST",
                { condition: "satisfactory", notes: "PRIVATE_INSPECTION_NOTE_DO_NOT_SHARE" },
                owner.cookie,
              )
            ).status,
            201,
          );
          const createdLot = await request(
            "/cooperative-lots",
            "POST",
            { requestId: randomUUID(), roomId, name: "Isolated group lot", crop: "Rice" },
            owner.cookie,
          );
          assert.equal(createdLot.status, 201);
          const lotId = createdLot.data.data._id,
            p = "/cooperative-lots/" + lotId;
          const secondLot = await request(
            "/cooperative-lots",
            "POST",
            { requestId: randomUUID(), roomId, name: "Second isolated group", crop: "Rice" },
            owner.cookie,
          );
          assert.equal(secondLot.status, 201, "Empty lots must not collide in the unique order index");
          const proposed = await request(
            p + "/links",
            "POST",
            { requestId: randomUUID(), listingId, orderId, consent: true },
            owner.cookie,
          );
          assert.equal(proposed.status, 201);
          const link = proposed.data.data.links[0];
          assert.equal(proposed.data.data.totalKg, 0);
          const pending = await request(p, "GET", undefined, outsider.cookie);
          assert.equal(pending.data.data.links.length, 0);
          assert.equal(
            (await request(p + "/links/" + link.id + "/accept", "POST", {}, buyer.cookie)).status,
            200,
          );
          const visible = await request(p, "GET", undefined, outsider.cookie);
          assert.equal(visible.data.data.totalKg, 20);
          assert.equal(JSON.stringify(visible.data).includes("totalPaise"), false);
          assert.equal(JSON.stringify(visible.data).includes("buyerId"), false);
          assert.equal(visible.data.data.links[0].sellerInspection.condition, "satisfactory");
          assert.equal(JSON.stringify(visible.data).includes("PRIVATE_INSPECTION_NOTE_DO_NOT_SHARE"), false);
          await require("../models/ActionRoom").updateOne(
            { _id: roomId },
            { $pull: { participants: buyer.id } },
          );
          assert.equal(
            (await request(p, "GET", undefined, outsider.cookie)).data.data.links.length,
            0,
            "Former member contributions must not remain shared with the group",
          );
          const paused = (await request(p, "GET", undefined, owner.cookie)).data.data;
          assert.equal(paused.totalKg, 0);
          assert.equal(paused.links[0].sharingActive, false);
          await require("../models/ActionRoom").updateOne(
            { _id: roomId },
            { $addToSet: { participants: buyer.id } },
          );
          assert.equal((await require("../models/CropListing").findById(listingId).lean()).quantity, 80);
          assert.equal(
            (
              await request(
                "/cooperative-lots/" + secondLot.data.data._id + "/links",
                "POST",
                { requestId: randomUUID(), listingId, orderId, consent: true },
                owner.cookie,
              )
            ).status,
            409,
          );
          assert.equal(
            (await request("/marketplace/orders/" + orderId + "/cancel", "POST", {}, buyer.cookie)).status,
            200,
          );
          assert.equal((await request(p, "GET", undefined, owner.cookie)).data.data.totalKg, 0);
          assert.equal((await require("../models/CropListing").findById(listingId).lean()).quantity, 100);
          assert.equal(
            (await request(p + "/links/" + link.id + "/revoke", "POST", {}, buyer.cookie)).status,
            200,
          );
          assert.equal((await request(p, "GET", undefined, outsider.cookie)).data.data.links.length, 0);
        },
      );
      if (process.env.FOUNDATION_RECOVERY_CONTAINER)
        await t.test("new records and private evidence restore with identical BSON and indexes", async () => {
          const { execFileSync } = require("node:child_process");
          const output = execFileSync(
            process.execPath,
            [
              require("node:path").resolve(__dirname, "../scripts/verify-recovery.js"),
              process.env.FOUNDATION_RECOVERY_CONTAINER,
              database,
            ],
            { encoding: "utf8", timeout: 120000 },
          );
          assert.equal(JSON.parse(output.trim()).status, "passed");
          console.log(output.trim());
        });
    } finally {
      if (server.listening) await new Promise((resolve) => server.close(resolve));
      if (mongoose.connection.name === database) await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
