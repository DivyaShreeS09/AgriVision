const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const mongoose = require("mongoose");

const suffix = randomBytes(8).toString("hex");
const database = "agrivision_test_" + suffix;
const origin = "http://localhost:3000";
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/" + database;
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.NODE_ENV = "development";
process.env.EMAIL_ENABLED = "false";
process.env.APP_URL = origin;
const { server } = require("../server");

test("Farm details are editable only by the owner and preserve geometry and evidence identity", async (t) => {
  try {
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 4000 });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = "http://127.0.0.1:" + server.address().port + "/api";
    const request = (path, method, body, cookie) =>
      fetch(base + path, {
        method,
        headers: {
          Origin: origin,
          "Content-Type": "application/json",
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      });
    async function account(name, role) {
      const response = await request("/users/register", "POST", {
        name,
        role,
        email: name + "-" + suffix + "@example.test",
        password: randomBytes(18).toString("hex"),
      });
      assert.equal(response.status, 201);
      return response.headers.get("set-cookie").split(";")[0];
    }
    const owner = await account("Owner", "farmer");
    const outsider = await account("Outsider", "farmer");
    const trader = await account("Trader", "trader");
    const ring = [
      [78, 10],
      [78.002, 10],
      [78.002, 10.002],
      [78, 10.002],
    ];
    const created = await request(
      "/farms/add",
      "POST",
      {
        farmName: "Test field",
        cropType: "Rice",
        district: "Madurai",
        location: { lng: 78.001, lat: 10.001 },
        boundaries: ring,
      },
      owner,
    );
    assert.equal(created.status, 201);
    const before = (await created.json()).data;
    const path = "/farms/" + before._id;
    const details = { farmName: "North field", soilType: "Clay loam" };
    assert.equal((await request(path, "PATCH", details, outsider)).status, 404);
    assert.equal((await request(path, "PATCH", details, trader)).status, 403);
    assert.equal((await request(path, "PATCH", { ...details, boundaries: ring }, owner)).status, 400);
    const updated = await request(path, "PATCH", details, owner);
    assert.equal(updated.status, 200);
    const { data: after } = await updated.json();
    for (const field of ["_id", "boundaries", "location", "area", "cropType", "district", "farmerId"]) {
      assert.deepEqual(after[field], before[field], field);
    }
    assert.equal(after.farmName, details.farmName);
    assert.equal(after.soilType, details.soilType);
    await t.test("Private history traverses timestamp ties and pages without matching PNGs", async () => {
      const Observation = require("../models/Observation");
      const Preview = require("../models/SatellitePreview");
      const acquiredAt = new Date("2024-06-01T08:00:00Z");
      const processedAt = new Date("2024-06-02T08:00:00Z");
      const records = await Observation.insertMany(
        Array.from({ length: 105 }, (_, index) => ({
          farmId: before._id,
          itemId: "paging-" + index,
          sensor: "sentinel-2",
          acquiredAt,
          processedAt,
          provider: "Isolated test",
          resolutionM: 20,
          validCoverage: 1,
          spatialState: "expected",
          result: { status: "available" },
        })),
      );
      await Preview.insertMany([
        {
          _id: records[0]._id,
          farmId: before._id,
          processedAt,
          metadata: { acquired_at: acquiredAt.toISOString() },
          layers: { NDVI: Buffer.from("private test raster") },
        },
      ]);
      const history = "/intelligence/" + before._id + "/observations";
      const previews = "/intelligence/" + before._id + "/satellite/previews";
      const first = await (await request(history, "GET", undefined, owner)).json();
      assert.equal(first.data.length, 100);
      const second = await (
        await request(history + "?cursor=" + encodeURIComponent(first.next_cursor), "GET", undefined, owner)
      ).json();
      assert.equal(second.next_cursor, null);
      assert.deepEqual(
        [...first.data, ...second.data].map((row) => row._id),
        records.map((row) => String(row._id)).reverse(),
      );
      const empty = await (await request(previews, "GET", undefined, owner)).json();
      assert.deepEqual(empty.data, []);
      const next = await (
        await request(previews + "?cursor=" + encodeURIComponent(empty.next_cursor), "GET", undefined, owner)
      ).json();
      assert.equal(next.data.length, 1);
      assert.equal(next.data[0].id, String(records[0]._id));
      assert.equal(next.data[0].layers, undefined);
      assert.equal((await request(history + "?cursor=invalid", "GET", undefined, owner)).status, 400);
      assert.equal(
        (await request(history + "?start_date=2024-06-02&end_date=2024-06-01", "GET", undefined, owner))
          .status,
        400,
      );
      assert.equal((await request(previews + "?limit=1", "GET", undefined, outsider)).status, 404);
      const filtered = await (
        await request(history + "?sensor=landsat&limit=1", "GET", undefined, owner)
      ).json();
      assert.deepEqual(filtered.data, []);
      const statuses = async (path, count) =>
        (
          await Promise.all(Array.from({ length: count }, () => request(path, "GET", undefined, owner)))
        ).map((reply) => reply.status);
      assert.ok(
        (await statuses(previews + "/" + "a".repeat(24) + "/NDVI", 40)).every((status) => status === 404),
        "flipping through saved pictures stays inside their own budget",
      );
      assert.ok(
        (await statuses("/intelligence/" + before._id + "/satellite/collection", 13)).includes(429),
        "other saved reads keep their tighter budget",
      );
    });
  } finally {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
