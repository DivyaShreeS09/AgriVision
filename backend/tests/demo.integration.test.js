const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const mongoose = require("mongoose");
const origin = "http://localhost:3000";
const database = "agrivision_test_" + randomBytes(8).toString("hex");
process.env.MONGO_URI = (process.env.LIFECYCLE_TEST_MONGO || "mongodb://127.0.0.1:27017/") + database;
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.EMAIL_ENABLED = "false";
process.env.NODE_ENV = "development";
delete process.env.DEMO_USER_IDS;
const { server } = require("../server");

test("the demo reads sample records, changes nothing and stays apart from genuine accounts", async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const call = async (path, { method = "GET", body, cookie } = {}) => {
      const response = await fetch(base + path, {
        method,
        headers: {
          Origin: origin,
          "Content-Type": "application/json",
          ...(cookie ? { Cookie: cookie } : {}),
        },
        ...(body || method !== "GET" ? { body: JSON.stringify(body ?? {}) } : {}),
      });
      const cookies = response.headers.getSetCookie().map((line) => line.split(";")[0]);
      return {
        status: response.status,
        data: await response.json().catch(() => null),
        cookie: cookies.join("; "),
      };
    };
    const register = async (name, role) => {
      const made = await call("/users/register", {
        method: "POST",
        body: {
          name,
          role,
          email: `${randomBytes(5).toString("hex")}@example.test`,
          password: "Isolated-test-2026",
        },
      });
      assert.equal(made.status, 201);
      return { cookie: made.cookie, id: (await call("/users/me", { cookie: made.cookie })).data.data.id };
    };
    assert.equal((await call("/users/demo", { method: "POST" })).status, 503);

    const sample = await register("Sample farmer", "farmer");
    const genuine = await register("Genuine farmer", "farmer");
    const trader = await register("Genuine trader", "trader");
    process.env.DEMO_USER_IDS = sample.id;
    const farm = {
      farmName: "Field",
      cropType: "Paddy",
      coordinates: [
        [79.1, 10.8],
        [79.102, 10.8],
        [79.102, 10.802],
        [79.1, 10.802],
        [79.1, 10.8],
      ],
    };
    const Listing = require("../models/CropListing");
    const Farm = require("../models/Farm");
    const farms = {};
    for (const owner of [sample, genuine]) {
      farms[owner.id] = await Farm.collection.insertOne({
        farmerId: new mongoose.Types.ObjectId(owner.id),
        farmName: farm.farmName,
        cropType: farm.cropType,
        area: 1,
        areaUnit: "hectares",
        createdAt: new Date(),
        location: { type: "Point", coordinates: farm.coordinates[0] },
        boundaries: { type: "Polygon", coordinates: [farm.coordinates] },
      });
      await Listing.collection.insertOne({
        farmerId: new mongoose.Types.ObjectId(owner.id),
        farmId: farms[owner.id].insertedId,
        cropName: owner === sample ? "Sample paddy" : "Genuine paddy",
        quantity: 100,
        unit: "kg",
        pricePerUnit: 20,
        status: "available",
        createdAt: new Date(),
      });
    }

    const opened = await call("/users/demo", { method: "POST" });
    assert.equal(opened.status, 200);
    const demo = opened.cookie;
    const me = (await call("/users/me", { cookie: demo })).data.data;
    assert.equal(me.demo, true);
    assert.equal(me.email, "");
    assert.equal((await call("/farms", { cookie: demo })).data.data.length, 1);

    const before = await Promise.all(
      [Farm, Listing, require("../models/User")].map((model) => model.countDocuments()),
    );
    for (const [method, path] of [
      ["POST", "/farms/add"],
      ["PATCH", `/farms/${farms[sample.id].insertedId}/details`],
      ["DELETE", `/farms/${farms[sample.id].insertedId}`],
      ["POST", "/marketplace/create"],
      ["POST", "/auctions/create"],
      ["POST", "/action-rooms"],
      ["PUT", "/notifications/read"],
      ["POST", "/users/logout-all"],
    ]) {
      const refused = await call(path, { method, cookie: demo });
      assert.ok([403, 404].includes(refused.status), `${method} ${path} answered ${refused.status}`);
      if (refused.status === 403) assert.equal(refused.data.code, "DEMO_READ_ONLY");
    }
    assert.deepEqual(
      await Promise.all([Farm, Listing, require("../models/User")].map((model) => model.countDocuments())),
      before,
    );
    // Another person's field stays private.
    const other = await call(`/intelligence/${farms[genuine.id].insertedId}/weather`, {
      method: "POST",
      cookie: demo,
    });
    assert.ok([403, 404].includes(other.status));

    const crops = async (cookie) =>
      (await call("/marketplace/all", { cookie })).data.data.map((listing) => listing.cropName);
    assert.deepEqual(await crops(demo), ["Sample paddy"]);
    assert.deepEqual(await crops(trader.cookie), ["Genuine paddy"]);

    // Sample lots show a believable timetable to demo visitors only; the stored record keeps its own times.
    const Auction = require("../models/Auction");
    const stored = { startTime: new Date(Date.now() - 1000), endTime: new Date(Date.now() + 45 * 86400000) };
    await Auction.collection.insertOne({
      farmerId: new mongoose.Types.ObjectId(sample.id),
      farmId: farms[sample.id].insertedId,
      cropName: "Sample lot",
      quantity: 100,
      startingBid: 10,
      currentHighestBid: 10,
      status: "active",
      ...stored,
    });
    const [lot] = (await call("/auctions/all", { cookie: demo })).data.data;
    assert.ok(Date.parse(lot.startTime) < Date.now() && Date.parse(lot.endTime) > Date.now());
    assert.ok(Date.parse(lot.endTime) - Date.now() < 3 * 86400000);
    const [own] = (await call("/auctions/all", { cookie: sample.cookie })).data.data;
    assert.equal(Date.parse(own.endTime), +stored.endTime);
    assert.deepEqual((await call("/auctions/all", { cookie: trader.cookie })).data.data, []);
    // The recovery page asks this before it shows a form.
    assert.equal((await call("/health")).data.account_email, false);

    // Opening the demo never replaces a genuine session.
    assert.equal((await call("/users/demo", { method: "POST", cookie: genuine.cookie })).status, 409);
    assert.equal((await call("/users/me", { cookie: genuine.cookie })).data.data.demo, undefined);

    assert.equal((await call("/users/logout", { method: "POST", cookie: demo })).status, 200);
    process.env.DEMO_USER_IDS = "";
    assert.equal((await call("/users/me", { cookie: demo })).status, 401);

    // Public guidance needs no account. A field's own warnings still do.
    for (const path of ["/planning/schemes", "/intelligence/sources"])
      assert.equal((await call(path)).status, 200);
    assert.equal((await call(`/planning/alerts?farmId=${farms[sample.id].insertedId}`)).status, 401);
    assert.equal((await call("/farms")).status, 401);
  } finally {
    delete process.env.DEMO_USER_IDS;
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === database)
      await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    await new Promise((resolve) => server.close(resolve));
  }
});
