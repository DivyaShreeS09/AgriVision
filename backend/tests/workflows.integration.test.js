const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes, randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const dbName = "agrivision_test_" + randomBytes(8).toString("hex");
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/" + dbName;
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.NODE_ENV = "development";
process.env.EMAIL_ENABLED = "true";
process.env.EMAIL_MODE = "mailpit";
process.env.APP_URL = "http://localhost:3000";
const { server } = require("../server");
const User = require("../models/User");
const { createServer } = require("node:http");
const { io: connectSocket } = require("../../frontend/node_modules/socket.io-client");
const prefix = randomUUID();
const password = randomBytes(20).toString("hex");
let base;

async function request(path, method = "GET", body, cookie, origin = "http://localhost:3000") {
  const res = await fetch(base + "/api" + path, {
    method,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), Origin: origin },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  const raw = await res.text();
  let data;

  try {
    data = JSON.parse(raw);
  } catch {
    assert.fail(`${method} ${path}: HTTP ${res.status}, expected JSON, received ${raw.slice(0, 200)}`);
  }

  return {
    status: res.status,
    data,
    cookie: res.headers.get("set-cookie"),
    cors: res.headers.get("access-control-allow-origin"),
  };
}

async function account(name, role) {
  const email = prefix + "-" + name + "@example.test";
  const reply = await request("/users/register", "POST", { name, email, password, role });
  assert.equal(reply.status, 201);
  assert.match(reply.cookie, /HttpOnly/i);
  assert.match(reply.cookie, /SameSite=Strict/i);
  assert.equal(reply.data.token, undefined);
  return { id: reply.data.user.id, email, cookie: reply.cookie.split(";")[0] };
}

async function mailToken(email, page, skip) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const mailbox = "http://127.0.0.1:8025/api/v1";
    const res = await fetch(mailbox + "/search?query=" + encodeURIComponent("to:" + email), {
      signal: AbortSignal.timeout(4000),
    });
    assert.equal(res.status, 200);
    const { messages } = await res.json();
    for (const item of messages) {
      const response = await fetch(mailbox + "/message/" + item.ID, { signal: AbortSignal.timeout(4000) });
      const message = await response.json();
      const found = String(message.HTML).match(new RegExp("/" + page + "#token=([a-f0-9]{64})"));
      if (found && found[1] !== skip) return found[1];
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  assert.fail("Expected matching recovery email in Mailpit");
}

test("Isolated application workflows", async (t) => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 4000 });
  await User.init();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = "http://127.0.0.1:" + server.address().port;
  try {
    const farmer = await account("Farmer", "farmer");
    const other = await account("Other", "farmer");
    const trader = await account("Trader", "trader");
    let farmId, listingId, orderId, roomId, auctionId;
    const ring = [
      [78, 10],
      [78.002, 10],
      [78.002, 10.002],
      [78, 10.002],
    ];
    const farm = {
      farmName: "Test field",
      cropType: "Rice",
      district: "Madurai",
      location: { lng: 78.001, lat: 10.001 },
      boundaries: ring,
      area: 999,
    };
    await t.test("Cookie origin checks and allowed CORS", async () => {
      const denied = await request(
        "/users/profile",
        "PATCH",
        { name: "Changed name" },
        farmer.cookie,
        "http://example.test",
      );
      assert.equal(denied.status, 403);
      assert.equal(denied.cors, null);
      assert.equal(
        (await request("/users/me", "GET", undefined, farmer.cookie)).cors,
        "http://localhost:3000",
      );
    });
    await t.test("Farm geometry is closed, measured on the server and restricted to owners", async () => {
      assert.equal((await request("/farms/add", "POST", farm, trader.cookie)).status, 403);
      const bad = await request(
        "/farms/add",
        "POST",
        { ...farm, boundaries: [ring[0], ring[2], ring[1], ring[3]] },
        farmer.cookie,
      );
      assert.equal(bad.status, 400);
      const created = await request("/farms/add", "POST", farm, farmer.cookie);
      assert.equal(created.status, 201);
      farmId = created.data.data._id;
      assert.notEqual(created.data.data.area, 999);
      assert.deepEqual(created.data.data.boundaries.coordinates[0].at(-1), ring[0]);
      assert.equal((await request("/farms/" + farmId + "/analyze", "POST", {}, other.cookie)).status, 404);
      assert.equal(
        (await request("/farms/" + farmId + "/analyze", "POST", {}, farmer.cookie)).data.data.status,
        "unavailable",
      );
    });
    await t.test(
      "Listings require farm ownership and inventory reservations are atomic and idempotent",
      async () => {
        const payload = { farmId, cropName: "Rice", quantity: 3, pricePerUnit: 24 };
        assert.equal((await request("/marketplace/create", "POST", payload, other.cookie)).status, 404);
        const listing = await request("/marketplace/create", "POST", payload, farmer.cookie);
        assert.equal(listing.status, 201);
        listingId = listing.data.data._id;
        const reservation = { listingId, quantityToBuy: 2, requestId: randomUUID() };
        const replies = await Promise.all([
          request("/marketplace/buy", "POST", reservation, trader.cookie),
          request("/marketplace/buy", "POST", reservation, trader.cookie),
        ]);
        assert.deepEqual(replies.map((r) => r.status).sort(), [200, 201]);
        assert.equal(
          (
            await request(
              "/marketplace/buy",
              "POST",
              { ...reservation, requestId: randomUUID() },
              trader.cookie,
            )
          ).status,
          409,
        );
        orderId = replies.find((r) => r.status === 201).data.data._id;
        assert.equal(
          (await request("/marketplace/orders", "GET", undefined, other.cookie)).data.data.length,
          0,
        );
        assert.equal(
          (await request("/marketplace/all", "GET", undefined, trader.cookie)).data.data[0].quantity,
          1,
        );
      },
    );
    await t.test("Only opted-in buyer preferences match owned district and inventory", async () => {
      const payload = {
        enabled: true,
        businessName: "Fixture cooperative",
        crop: "Rice",
        district: "Madurai",
        minimumKg: 1,
      };
      const preference = "/buyer-matching/preferences";
      const matches = "/buyer-matching/listings/" + listingId;
      assert.equal((await request(preference, "PUT", payload, farmer.cookie)).status, 403);
      assert.equal((await request(preference, "PUT", payload, trader.cookie)).status, 200);
      const found = await request(matches, "GET", undefined, farmer.cookie);
      assert.deepEqual(found.data.data, [
        {
          businessName: "Fixture cooperative",
          crop: "Rice",
          district: "Madurai",
          minimumKg: 1,
          grade: null,
          gradeMatch: "any_grade",
        },
      ]);
      assert.equal(found.data.availableQuantityKg, 1);
      const exact = await account("GradeOptIn", "trader");
      assert.equal(
        (
          await request(
            preference,
            "PUT",
            { ...payload, businessName: "Grade fixture", grade: "A" },
            exact.cookie,
          )
        ).status,
        200,
      );
      const ranked = await request(matches, "GET", undefined, farmer.cookie);
      assert.deepEqual(
        ranked.data.data.map((row) => [row.businessName, row.gradeMatch]),
        [
          ["Grade fixture", "preferred_grade"],
          ["Fixture cooperative", "any_grade"],
        ],
      );
      for (const change of [{ grade: "B" }, { district: "Dindigul" }, { minimumKg: 2 }, { crop: "Tomato" }]) {
        assert.equal(
          (await request(preference, "PUT", { ...payload, grade: "A", ...change }, exact.cookie)).status,
          200,
        );
        assert.equal((await request(matches, "GET", undefined, farmer.cookie)).data.data.length, 1);
      }
      assert.equal((await request(preference, "PUT", { enabled: false }, exact.cookie)).status, 200);
      assert.equal((await request(matches, "GET", undefined, other.cookie)).status, 404);
      assert.equal((await request(preference, "PUT", { enabled: false }, trader.cookie)).status, 200);
      assert.deepEqual((await request(matches, "GET", undefined, farmer.cookie)).data.data, []);
    });

    await t.test("Seller inspection is private and immutable", async () => {
      const path = "/marketplace/orders/" + orderId + "/inspection";
      const payload = {
        condition: "satisfactory",
        notes: "Fixture seller inspection",
      };

      assert.equal((await request(path, "POST", payload)).status, 401);

      assert.equal((await request(path, "POST", payload, other.cookie)).status, 409);

      assert.equal((await request(path, "POST", payload, trader.cookie)).status, 409);

      assert.equal((await request(path, "POST", { condition: "certified" }, farmer.cookie)).status, 400);

      assert.equal(
        (await request(path, "POST", { ...payload, notes: "x".repeat(501) }, farmer.cookie)).status,
        400,
      );

      assert.equal(
        (await request(path, "POST", { ...payload, at: "2020-01-01" }, farmer.cookie)).status,
        400,
      );

      const replies = await Promise.all([
        request(path, "POST", payload, farmer.cookie),
        request(path, "POST", payload, farmer.cookie),
      ]);

      assert.deepEqual(replies.map((result) => result.status).sort(), [201, 409]);

      const CropListing = require("../models/CropListing");
      const listing = await CropListing.findById(listingId).select("+orders");
      const saved = listing.orders.id(orderId).sellerInspection;

      assert.equal(saved.condition, "satisfactory");
      assert.equal(saved.notes, payload.notes);
      assert.ok(saved.at instanceof Date);
    });

    await t.test("Fulfillment records authorized workflow events", async () => {
      const path = "/marketplace/orders/" + orderId;
      assert.equal((await request(path, "PATCH", { status: "received" }, trader.cookie)).status, 409);
      assert.equal((await request(path, "PATCH", { status: "dispatched" }, other.cookie)).status, 409);
      const dispatches = await Promise.all(
        [1, 2].map(() => request(path, "PATCH", { status: "dispatched" }, farmer.cookie)),
      );
      assert.deepEqual(
        dispatches.map((result) => result.status),
        [200, 200],
      );
      assert.equal((await request(path, "PATCH", { status: "received" }, trader.cookie)).status, 200);
      const orders = await request("/marketplace/orders", "GET", undefined, trader.cookie);
      assert.deepEqual(
        orders.data.data[0].order.events.map((event) => event.status),
        ["reserved", "dispatched", "received"],
      );
    });

    await t.test("Order trace is private and preserves fulfillment history", async () => {
      const path = "/marketplace/orders/" + orderId + "/trace";

      assert.equal((await request(path)).status, 401);

      assert.equal((await request(path, "GET", undefined, other.cookie)).status, 404);

      const seller = await request(path, "GET", undefined, farmer.cookie);
      const buyer = await request(path, "GET", undefined, trader.cookie);

      assert.equal(seller.status, 200);
      assert.equal(buyer.status, 200);
      assert.deepEqual(seller.data.data, buyer.data.data);

      const trace = buyer.data.data;

      assert.equal(trace.status, "available");
      assert.equal(trace.simulation, true);
      assert.equal(trace.batch_reference, listingId);
      assert.equal(trace.order_reference, orderId);
      assert.equal(trace.quantity_kg, 2);
      assert.equal(trace.harvest_date, null);
      assert.equal(trace.quality.verification, "seller_declared");
      assert.equal(trace.fulfillment_status, "received");
      assert.ok(Date.parse(trace.listed_at) <= Date.parse(trace.events[0].at));
      assert.equal(trace.events[0].inventory_delta_kg, -2);

      assert.deepEqual(
        trace.events.map((event) => event.status),
        ["reserved", "dispatched", "received"],
      );

      assert.equal(trace.buyerId, undefined);
      assert.equal(trace.farmerId, undefined);
      assert.equal(trace.requestId, undefined);
    });

    await t.test("Trace endpoint rejects malformed and nonexistent identifiers", async () => {
      assert.equal(
        (await request("/marketplace/orders/invalid/trace", "GET", undefined, farmer.cookie)).status,
        400,
      );

      const missing = new mongoose.Types.ObjectId().toString();

      assert.equal(
        (await request("/marketplace/orders/" + missing + "/trace", "GET", undefined, farmer.cookie)).status,
        404,
      );
    });

    await t.test("Buyer receipt inspection persists without replacing seller evidence", async () => {
      const path = "/marketplace/orders/" + orderId + "/inspection";
      const payload = {
        condition: "mixed",
        notes: "Fixture receipt discrepancy",
      };

      assert.equal((await request(path, "POST", payload, other.cookie)).status, 409);

      assert.equal((await request(path, "POST", payload, farmer.cookie)).status, 409);

      assert.equal((await request(path, "POST", payload, trader.cookie)).status, 201);

      assert.equal((await request(path, "POST", { condition: "damaged" }, trader.cookie)).status, 409);

      const trace = await request(
        "/marketplace/orders/" + orderId + "/trace",
        "GET",
        undefined,
        trader.cookie,
      );

      assert.equal(trace.status, 200);

      const quality = trace.data.data.quality;

      assert.equal(quality.seller_inspection.condition, "satisfactory");

      assert.equal(quality.buyer_inspection.condition, "mixed");

      assert.equal(quality.buyer_inspection.verification, "participant_declared");

      assert.equal(quality.buyer_inspection.notes, payload.notes);
    });

    await t.test("Harvest dates persist and future dates are rejected", async () => {
      const payload = {
        farmId,
        cropName: "Harvest fixture",
        quantity: 10,
        pricePerUnit: 20,
        qualityGrade: "B",
      };

      const future = new Date(Date.now() + 86400000).toISOString();

      assert.equal(
        (await request("/marketplace/create", "POST", { ...payload, harvestDate: future }, farmer.cookie))
          .status,
        400,
      );

      const harvestDate = new Date(Date.now() - 86400000);
      harvestDate.setUTCMilliseconds(842);
      const harvestTimestamp = harvestDate.toISOString();

      const created = await request(
        "/marketplace/create",
        "POST",
        { ...payload, harvestDate: harvestTimestamp },
        farmer.cookie,
      );

      assert.equal(created.status, 201);

      const CropListing = require("../models/CropListing");
      const saved = await CropListing.findById(created.data.data._id);

      assert.equal(created.data.data.harvestDate, harvestTimestamp);
      assert.equal(saved.harvestDate.toISOString(), harvestTimestamp);

      const reserved = await request(
        "/marketplace/buy",
        "POST",
        {
          listingId: String(saved._id),
          quantityToBuy: 1,
          requestId: randomUUID(),
        },
        trader.cookie,
      );

      assert.equal(reserved.status, 201);

      const trace = await request(
        "/marketplace/orders/" + reserved.data.data._id + "/trace",
        "GET",
        undefined,
        trader.cookie,
      );

      assert.equal(trace.status, 200);
      assert.equal(trace.data.data.harvest_date, harvestTimestamp);
      assert.equal(trace.data.data.quality.grade, "B");

      assert.equal(
        (
          await request(
            "/marketplace/orders/" + reserved.data.data._id + "/cancel",
            "POST",
            {},
            trader.cookie,
          )
        ).status,
        200,
      );

      assert.equal(
        (await request("/marketplace/" + saved._id + "/delist", "POST", {}, farmer.cookie)).status,
        200,
      );
    });

    await t.test("Marketplace activity is authenticated and owner scoped", async () => {
      const path = "/marketplace/activity";

      assert.equal((await request(path)).status, 401);

      assert.equal((await request(path, "GET", undefined, trader.cookie)).status, 403);

      const result = await request(path, "GET", undefined, farmer.cookie);

      assert.equal(result.status, 200);

      const data = result.data.data;

      assert.equal(data.simulation, true);
      assert.equal(data.regional_demand.status, "unavailable");

      const rice = data.crops.find((row) => row.crop === "rice");

      assert.ok(rice);
      assert.equal(rice.received_kg, 2);
      assert.equal(rice.available_kg, 1);

      const otherResult = await request(path, "GET", undefined, other.cookie);

      assert.equal(otherResult.status, 200);
      assert.equal(otherResult.data.data.crops.length, 0);
    });

    await t.test(
      "Cancellation is account-scoped, restocks once, and preserves an explicit delist",
      async () => {
        const first = await request(
          "/marketplace/create",
          "POST",
          { farmId, cropName: "Cancel test rice", quantity: 3, pricePerUnit: 24 },
          farmer.cookie,
        );
        assert.equal(first.status, 201);
        const id = first.data.data._id;
        const reserved = await request(
          "/marketplace/buy",
          "POST",
          { listingId: id, quantityToBuy: 3, requestId: randomUUID() },
          trader.cookie,
        );
        assert.equal(reserved.status, 201);
        const path = "/marketplace/orders/" + reserved.data.data._id + "/cancel";
        assert.equal((await request(path, "POST", {}, other.cookie)).status, 409);
        const attempts = await Promise.all([
          request(path, "POST", {}, farmer.cookie),
          request(path, "POST", {}, trader.cookie),
        ]);
        assert.deepEqual(
          attempts.map((result) => result.status),
          [200, 200],
        );
        const CropListing = require("../models/CropListing");
        const restored = await CropListing.findById(id).select("+orders");
        assert.equal(restored.quantity, 3);
        assert.equal(restored.status, "available");
        assert.deepEqual(
          restored.orders[0].events.map((event) => event.status),
          ["reserved", "cancelled"],
        );
        assert.deepEqual(
          restored.orders[0].events.map((event) => event.inventoryDeltaKg),
          [-3, 3],
        );
        const ledger = await request(path.replace("/cancel", "/trace"), "GET", undefined, trader.cookie);
        assert.deepEqual(
          ledger.data.data.events.map((event) => event.inventory_delta_kg),
          [-3, 3],
        );
        const second = await request(
          "/marketplace/buy",
          "POST",
          { listingId: id, quantityToBuy: 1, requestId: randomUUID() },
          trader.cookie,
        );
        assert.equal(second.status, 201);
        const delist = "/marketplace/" + id + "/delist";
        assert.equal((await request(delist, "POST", {}, trader.cookie)).status, 403);
        assert.deepEqual(
          (await Promise.all([1, 2].map(() => request(delist, "POST", {}, farmer.cookie)))).map(
            (response) => response.status,
          ),
          [200, 200],
        );
        assert.equal(
          (
            await request(
              "/marketplace/orders/" + second.data.data._id + "/cancel",
              "POST",
              {},
              trader.cookie,
            )
          ).status,
          200,
        );
        const delisted = await CropListing.findById(id);
        assert.equal(delisted.status, "delisted");
        assert.equal(delisted.quantity, 3);
        const removalTrace = await request(
          "/marketplace/orders/" + second.data.data._id + "/trace",
          "GET",
          undefined,
          trader.cookie,
        );
        assert.equal(removalTrace.data.data.delisted_at, delisted.delistedAt.toISOString());
        assert.equal((await request(delist, "POST", {}, farmer.cookie)).status, 200);
        assert.equal(+(await CropListing.findById(id)).delistedAt, +delisted.delistedAt);
        assert.equal(
          (await request("/marketplace/orders/" + orderId + "/cancel", "POST", {}, farmer.cookie)).status,
          409,
        );
      },
    );
    await t.test("Auction updates preserve the highest bid under concurrent writes", async () => {
      const now = Date.now();
      const auction = await request(
        "/auctions/create",
        "POST",
        {
          farmId,
          cropName: "Rice",
          quantity: 20,
          startingBid: 100,
          startTime: new Date(now - 1000).toISOString(),
          endTime: new Date(now + 60000).toISOString(),
        },
        farmer.cookie,
      );
      assert.equal(auction.status, 201);
      auctionId = auction.data.data._id;
      await Promise.all(
        [110, 140, 120, 130].map((bidAmount) =>
          request("/auctions/" + auctionId + "/bid", "POST", { bidAmount }, trader.cookie),
        ),
      );
      const rows = await request("/auctions/all", "GET", undefined, trader.cookie);
      assert.equal(rows.data.data[0].currentHighestBid, 140);
    });
    await t.test("Action rooms, meetings and notifications respect account boundaries", async () => {
      const payload = { title: "Planning", startTime: new Date().toISOString(), participants: [trader.id] };
      const room = await request("/action-rooms/create", "POST", payload, farmer.cookie);
      roomId = room.data.data._id;
      assert.equal((await request("/action-rooms/" + roomId, "GET", undefined, trader.cookie)).status, 200);
      assert.equal((await request("/action-rooms/" + roomId, "GET", undefined, other.cookie)).status, 404);
      const meeting = await request(
        "/meetings/create",
        "POST",
        { ...payload, endTime: new Date(Date.now() + 3600000).toISOString() },
        farmer.cookie,
      );
      assert.equal(meeting.status, 201);
      const task = { title: "Check inventory", assignedTo: trader.id, meetingId: meeting.data.data._id };
      assert.equal((await request("/meetings/task", "POST", task, other.cookie)).status, 404);
      const assigned = await request("/meetings/task", "POST", task, farmer.cookie);
      assert.equal(assigned.status, 201);
      const taskPath = "/meetings/" + meeting.data.data._id + "/tasks/" + assigned.data.data._id;
      assert.equal((await request(taskPath, "PATCH", { status: "completed" }, trader.cookie)).status, 409);
      assert.equal((await request(taskPath, "PATCH", { status: "in-progress" }, other.cookie)).status, 404);
      assert.equal((await request(taskPath, "PATCH", { status: "in-progress" }, trader.cookie)).status, 200);
      assert.equal((await request(taskPath, "PATCH", { status: "completed" }, trader.cookie)).status, 200);
      const participantPath = "/meetings/" + meeting.data.data._id + "/participants";
      assert.equal(
        (await request(participantPath, "PATCH", { participants: [] }, trader.cookie)).status,
        404,
      );
      assert.equal(
        (await request(participantPath, "PATCH", { participants: [] }, farmer.cookie)).status,
        200,
      );
      assert.equal(
        (await request("/meetings/" + meeting.data.data._id, "GET", undefined, trader.cookie)).status,
        404,
      );
      assert.equal((await request("/notifications", "GET", undefined, other.cookie)).data.data.length, 0);
      assert.ok((await request("/notifications", "GET", undefined, trader.cookie)).data.data.length > 0);
    });
    await t.test("Realtime requires an account and scopes Action Room membership", async () => {
      const anonymous = connectSocket(base, { transports: ["websocket"], reconnection: false });
      const denied = await new Promise((resolve, reject) => {
        anonymous.on("connect", () => reject(new Error("Unexpected anonymous socket")));
        anonymous.on("connect_error", resolve);
      });
      anonymous.disconnect();
      assert.match(denied.message, /Authentication/);
      const member = connectSocket(base, {
        extraHeaders: { Cookie: trader.cookie, Origin: "http://localhost:3000" },
        transports: ["websocket"],
        reconnection: false,
      });
      const outsider = connectSocket(base, {
        extraHeaders: { Cookie: other.cookie, Origin: "http://localhost:3000" },
        transports: ["websocket"],
        reconnection: false,
      });
      try {
        await Promise.all(
          [member, outsider].map(
            (socket) =>
              new Promise((resolve, reject) => {
                socket.on("connect", resolve);
                socket.on("connect_error", reject);
              }),
          ),
        );
        assert.deepEqual(await member.timeout(3000).emitWithAck("joinRoom", { type: "action", id: roomId }), {
          success: true,
        });
        assert.deepEqual(
          await outsider.timeout(3000).emitWithAck("joinRoom", { type: "action", id: roomId }),
          { success: false },
        );
      } finally {
        member.disconnect();
        outsider.disconnect();
      }
    });
    await t.test("Satellite collection resumes in a new process and respects owner pause", async () => {
      const Collection = require("../models/SatelliteCollection");
      const Observation = require("../models/Observation");
      const execFile = require("node:util").promisify(require("node:child_process").execFile);
      const item = "scheduled-fixture";
      const now = new Date();
      const acquired_at = new Date(+now - 86400000).toISOString();
      const sample = { mean: 0.2, median: 0.2, min: 0.2, max: 0.2, valid_pixels: 20, valid_coverage: 0.8 };
      let attempts = 0;
      const provider = createServer((req, res) => {
        req.resume();
        res.setHeader("Content-Type", "application/json");
        if (req.url === "/satellite/search")
          return res.end(
            JSON.stringify({ observations: [{ item_id: item }, { item_id: item }], truncated: false }),
          );
        if (++attempts === 1) {
          res.statusCode = 503;
          return res.end(JSON.stringify({ status: "unavailable" }));
        }
        return res.end(
          JSON.stringify({
            status: "available",
            item_id: item,
            sensor: "sentinel-2",
            provider: "Test fixture",
            collection: "sentinel-2-c1-l2a",
            processing_method: "sentinel-c1-nearest-v3",
            acquired_at,
            processed_at: now.toISOString(),
            resolution_m: 20,
            quality_flags: [],
            coverage_detail: {
              field_pixels: 0,
              clear_pixel_coverage: 0,
              rgb_valid_coverage: 0,
              common_band_coverage: 0,
            },
            valid_coverage: 0,
            indices: Object.fromEntries(
              ["NDVI", "NDWI", "NDMI", "NDBI", "EVI", "SAVI"].map((key) => [key, sample]),
            ),
          }),
        );
      });
      await new Promise((resolve) => provider.listen(0, "127.0.0.1", resolve));
      const config = "/intelligence/" + farmId + "/satellite/collection";
      const preference = { enabled: true, sensor: "sentinel-2" };
      const run = async (seconds) => {
        const script = `
          const mongoose=require('mongoose');
          const assert=require('node:assert/strict');
          assert.match(new URL(process.env.MONGO_URI).pathname, /^\\/agrivision_test_[a-f0-9]+$/);
          (async()=>{
            await mongoose.connect(process.env.MONGO_URI,{serverSelectionTimeoutMS:4000});
            try {
              const {collectNext}=require('./services/satelliteCollection');
              process.stdout.write(JSON.stringify(await collectNext(new Date(process.argv[1]))));
            } finally { await mongoose.disconnect(); }
          })().catch(error=>{console.error(error.name);process.exitCode=1;});`;
        const result = await execFile(
          process.execPath,
          ["-e", script, new Date(+now + seconds * 1000).toISOString()],
          {
            cwd: require("node:path").resolve(__dirname, ".."),
            timeout: 10000,
            env: { ...process.env, INTELLIGENCE_URL: "http://127.0.0.1:" + provider.address().port },
          },
        );
        const collected = JSON.parse(result.stdout.trim());
        assert.equal(typeof collected, "boolean");
        return collected;
      };
      try {
        assert.equal((await request(config, "GET", undefined, farmer.cookie)).data.data, null);
        assert.equal((await request(config, "PUT", preference, other.cookie)).status, 404);
        assert.equal((await request(config, "PUT", preference, farmer.cookie)).status, 200);
        assert.equal(await run(10), true);
        const pending = await Collection.findOne({ farmId }).lean();
        assert.deepEqual(pending.pending, [item]);
        assert.equal(await run(20), false);
        assert.equal(await run(70), true);
        assert.equal((await Collection.findOne({ farmId })).failures, 1);
        assert.equal(await run(80), false);
        await Collection.updateOne(
          { farmId },
          { $set: { leaseUntil: new Date(+now + 200000), leaseToken: "interrupted-worker" } },
        );
        assert.equal(await run(195), false);
        const resumed = await Promise.all([run(210), run(210)]);
        assert.equal(resumed.filter(Boolean).length, 1);
        assert.equal(attempts, 2);
        assert.equal(await Observation.countDocuments({ farmId, sensor: "sentinel-2", itemId: item }), 1);
        const status = (await request(config, "GET", undefined, farmer.cookie)).data.data;
        assert.equal(status.completed, 1);
        assert.equal(status.pending, 0);
        assert.ok(status.lastSuccess);
        assert.equal(
          (await request(config, "PUT", { ...preference, enabled: false }, farmer.cookie)).data.data.enabled,
          false,
        );
        assert.equal(await run(172800), false);
        assert.equal((await request(config, "PUT", preference, farmer.cookie)).data.data.enabled, true);
        assert.equal(await run(172800), true);
        assert.equal(attempts, 2);
      } finally {
        await Collection.deleteOne({ farmId });
        await Observation.deleteOne({ farmId, itemId: item });
        await new Promise((resolve) => provider.close(resolve));
      }
    });
    await t.test(
      "Validated satellite response is persisted once and remains owner scoped",
      async (spatialTest) => {
        const item = "test-local-raster";
        const sample = { mean: 0.2, median: 0.2, min: 0.2, max: 0.2, valid_pixels: 20, valid_coverage: 0.8 };
        const png =
          "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nGNgAAKeKPP/DOIzlP6bi/P8BwAeGATGiFr/QgAAAABJRU5ErkJggg==";
        const observation = {
          status: "available",
          item_id: item,
          sensor: "sentinel-2",
          provider: "Deterministic test fixture",
          collection: "sentinel-2-c1-l2a",
          processing_method: "sentinel-c1-nearest-v3",
          acquired_at: "2025-02-10T09:00:00Z",
          processed_at: "2025-02-12T09:00:00Z",
          valid_coverage: 0.8,
          resolution_m: 20,
          quality_flags: [],
          indices: Object.fromEntries(
            ["NDVI", "NDWI", "NDMI", "NDBI", "EVI", "SAVI"].map((k) => [k, sample]),
          ),
          spatial: {
            version: "web-mercator-nearest-v1",
            crs: "EPSG:32644",
            display_crs: "EPSG:3857",
            affine: [20, 0, 500000, 0, -20, 1100000],
            bounds: [78, 10, 78.002, 10.002],
            width: 2,
            height: 2,
            source_width: 10,
            source_height: 10,
            native_band_m: { red: 10, green: 10, blue: 10, nir: 10, swir16: 20 },
            layers: Object.fromEntries(
              ["RGB", "NDVI", "NDMI", "NDWI", "NDBI", "EVI", "SAVI", "QUALITY"].map((name) => [name, png]),
            ),
          },
        };
        const provider = createServer((req, res) => {
          req.resume();
          res.setHeader("Content-Type", "application/json");
          if (req.url === "/weather") {
            res.statusCode = 503;
            return res.end(JSON.stringify({ status: "unavailable", reason: "Fixture provider failure" }));
          }
          if (
            req.url.startsWith("/commodity?") &&
            new URL(req.url, "http://localhost").searchParams.get("date") === "2025-02-10"
          ) {
            res.statusCode = 503;
            return res.end(
              JSON.stringify({
                status: "unavailable",
                reason: "Controlled fixture outage",
              }),
            );
          }
          if (req.url.startsWith("/commodity?"))
            return res.end(
              JSON.stringify({
                status: "available",
                unit: "INR/quintal",
                source: "AGMARKNET test fixture",
                source_url: "https://www.data.gov.in/",
                license: "Government Open Data License - India",
                attribution: "Test fixture only",
                source_version: "fixture-v1",
                provider_retrieved_at: "2025-02-10T12:00:00Z",
                records: [
                  {
                    state: "Tamil Nadu",
                    district: "Madurai",
                    market: "Test fixture market",
                    commodity: "Rice",
                    variety: "Common",
                    grade: "FAQ",
                    observed_date: "2025-02-10",
                    min_price: 2200,
                    modal_price: 2400,
                    max_price: 2600,
                  },
                ],
              }),
            );
          res.end(JSON.stringify(observation));
        });
        await new Promise((resolve) => provider.listen(0, "127.0.0.1", resolve));
        const previous = process.env.INTELLIGENCE_URL;
        process.env.INTELLIGENCE_URL = "http://127.0.0.1:" + provider.address().port;
        try {
          const path = "/intelligence/" + farmId;
          const input = {
            item_id: item,
            sensor: "sentinel-2",
            start_date: "2025-02-01",
            end_date: "2025-02-20",
          };
          assert.equal(
            (
              await request(
                path + "/satellite/process",
                "POST",
                { ...input, end_date: "2025-02-09" },
                farmer.cookie,
              )
            ).status,
            502,
          );
          assert.equal(
            (await request(path + "/satellite/process", "POST", input, farmer.cookie)).status,
            200,
          );
          assert.equal(
            (await request(path + "/satellite/process", "POST", input, farmer.cookie)).status,
            200,
          );
          const history = await request(path + "/observations", "GET", undefined, farmer.cookie);
          assert.equal(history.data.data.length, 1);
          assert.equal(history.data.data[0].acquiredAt, "2025-02-10T09:00:00.000Z");
          assert.equal(history.data.data[0].result.spatial, undefined);
          const previews = await request(path + "/satellite/previews", "GET", undefined, farmer.cookie);
          assert.equal(previews.status, 200);
          assert.equal(previews.data.data.length, 1);
          const previewPath = path + "/satellite/previews/" + history.data.data[0]._id;
          const image = await fetch(base + "/api" + previewPath + "/NDVI", {
            headers: { Cookie: farmer.cookie },
          });
          assert.equal(image.status, 200);
          assert.equal(image.headers.get("content-type"), "image/png");
          assert.equal(Buffer.from(await image.arrayBuffer()).toString("base64"), png);
          const tag = image.headers.get("etag");
          assert.equal(image.headers.get("cache-control"), "private, no-cache");
          const imageStatus = async (cookie) =>
            (
              await fetch(base + "/api" + previewPath + "/NDVI", {
                // As a browser asks; Node's fetch would otherwise add "no-cache" and force a full reply.
                headers: {
                  ...(cookie && { Cookie: cookie }),
                  "If-None-Match": tag,
                  "Cache-Control": "max-age=0",
                },
              })
            ).status;
          assert.equal(await imageStatus(farmer.cookie), 304);
          assert.equal(await imageStatus(other.cookie), 404, "a kept picture is not confirmed to another account");
          assert.equal(await imageStatus(), 401, "a kept picture is not confirmed after sign-out");
          await spatialTest.test(
            "Spatial layers require authentication and matching farm and observation",
            async () => {
              assert.equal((await request(path + "/satellite/previews")).status, 401);
              assert.equal(
                (await request(path + "/satellite/previews", "GET", undefined, other.cookie)).status,
                404,
              );
              const sibling = await request(
                "/farms/add",
                "POST",
                { ...farm, farmName: "Second owned field" },
                farmer.cookie,
              );
              assert.equal(sibling.status, 201);
              const siblingPath = "/intelligence/" + sibling.data.data._id + "/satellite/previews";
              assert.deepEqual((await request(siblingPath, "GET", undefined, farmer.cookie)).data.data, []);
              assert.equal(
                (
                  await request(
                    siblingPath + "/" + history.data.data[0]._id + "/NDVI",
                    "GET",
                    undefined,
                    farmer.cookie,
                  )
                ).status,
                404,
              );
              const SatellitePreview = require("../models/SatellitePreview");
              const { checkSpatialOrphans } = require("../scripts/check-spatial-orphans");
              const original = await SatellitePreview.findById(history.data.data[0]._id)
                .select("+layers")
                .lean();
              assert.equal(await SatellitePreview.countDocuments({ farmId }), 1);
              const { completedSatelliteItems } = require("../services/satelliteObservations");
              await SatellitePreview.updateOne({ _id: original._id }, { $set: { processedAt: new Date(0) } });
              assert.deepEqual(await completedSatelliteItems(farmId, "sentinel-2", [item]), []);
              await SatellitePreview.updateOne(
                { _id: original._id },
                { $set: { processedAt: original.processedAt } },
              );
              assert.deepEqual(await completedSatelliteItems(farmId, "sentinel-2", [item]), [item]);
              const orphanId = new mongoose.Types.ObjectId();
              await SatellitePreview.create({ ...original, _id: orphanId });
              assert.equal(
                (
                  await request(
                    path + "/satellite/previews/" + orphanId + "/NDVI",
                    "GET",
                    undefined,
                    farmer.cookie,
                  )
                ).status,
                404,
              );
              assert.equal((await checkSpatialOrphans()).orphans, 1);
              assert.ok(await SatellitePreview.exists({ _id: orphanId }));
              assert.equal((await checkSpatialOrphans({ apply: true })).removed, 1);
              assert.equal(await SatellitePreview.exists({ _id: orphanId }), null);
              assert.ok(await SatellitePreview.exists({ _id: original._id }));
            },
          );
          assert.equal(
            (await request(previewPath + "/INVALID", "GET", undefined, farmer.cookie)).status,
            400,
          );
          assert.equal((await request(path + "/observations", "GET", undefined, other.cookie)).status, 404);
          for (const context of [
            { crop_type: "Maize", region: "Tamil Nadu/Madurai" },
            { crop_type: "Rice", region: "Tamil Nadu/Chennai" },
          ]) {
            assert.equal(
              (
                await request(
                  path + "/yield",
                  "POST",
                  { ...context, season: "Whole Year", year: 2014 },
                  farmer.cookie,
                )
              ).status,
              400,
            );
          }
          const outOfRegion = await request(
            "/farms/add",
            "POST",
            {
              ...farm,
              farmName: "Out-of-region yield fixture",
              location: { lng: 0, lat: 65 },
              boundaries: [
                [0, 65],
                [0.001, 65],
                [0.001, 65.001],
                [0, 65.001],
              ],
            },
            farmer.cookie,
          );
          assert.equal(outOfRegion.status, 201);
          const screened = await request(
            "/intelligence/" + outOfRegion.data.data._id + "/yield",
            "POST",
            { crop_type: "Rice", region: "Tamil Nadu/Madurai", season: "Whole Year", year: 2014 },
            farmer.cookie,
          );
          assert.equal(screened.status, 200);
          assert.equal(screened.data.data.status, "unavailable");
          assert.match(screened.data.data.reason, /outside the supported Tamil Nadu region/);
          const weather = await request(path + "/weather", "POST", {}, farmer.cookie);
          assert.equal(weather.data.data.status, "unavailable");
          const prices = "/intelligence/commodity/prices?commodity=Rice";
          assert.equal((await request(prices, "GET", undefined, farmer.cookie)).status, 200);
          assert.equal((await request(prices, "GET", undefined, farmer.cookie)).status, 200);
          const saved = await request(
            "/intelligence/commodity/history?commodity=Rice",
            "GET",
            undefined,
            farmer.cookie,
          );
          assert.equal(saved.data.data.unit, "INR/quintal");
          assert.equal(saved.data.data.records.length, 1);
          assert.equal(saved.data.data.records[0].modal_price, 2400);

          assert.equal(saved.data.data.records[0].modal_inr_per_kg, 24);
          assert.equal(saved.data.data.records[0].source, "AGMARKNET test fixture");
          assert.equal(saved.data.data.records[0].source_version, "fixture-v1");
          assert.equal(saved.data.data.records[0].license, "Government Open Data License - India");

          const historical = await request(
            "/intelligence/commodity/prices?commodity=Rice&district=Madurai&date=2025-02-10",
            "GET",
            undefined,
            farmer.cookie,
          );
          assert.equal(historical.status, 200);
          assert.equal(historical.data.data.records.length, 1);
          assert.equal(historical.data.data.mode, "saved_fallback");
          assert.match(historical.data.data.warning, /saved observations/i);

          const filtered = await request(
            "/intelligence/commodity/history?commodity=Rice&district=Madurai&date=2025-02-10",
            "GET",
            undefined,
            farmer.cookie,
          );
          assert.equal(filtered.status, 200);
          assert.equal(filtered.data.data.records.length, 1);

          const absent = await request(
            "/intelligence/commodity/history?commodity=Rice&date=2025-02-11",
            "GET",
            undefined,
            farmer.cookie,
          );
          assert.equal(absent.data.data.status, "unavailable");

          const future = await request(
            "/intelligence/commodity/prices?date=2099-01-01",
            "GET",
            undefined,
            farmer.cookie,
          );
          assert.equal(future.status, 400);

          const invalid = await request(
            "/intelligence/commodity/prices?date=invalid",
            "GET",
            undefined,
            farmer.cookie,
          );
          assert.equal(invalid.status, 400);

          console.log("PASS commodity provenance, historical filters, deduplication and date validation");
        } finally {
          if (previous === undefined) delete process.env.INTELLIGENCE_URL;
          else process.env.INTELLIGENCE_URL = previous;
          await new Promise((resolve) => provider.close(resolve));
        }
      },
    );
    await t.test("Commodity API integration", async (t) => {
      const root = "/intelligence/commodity";
      const get = (path) => request(root + path, "GET", undefined, farmer.cookie);

      const exact = new URLSearchParams({
        state: "Tamil Nadu",
        district: "Madurai",
        market: "Test fixture market",
        commodity: "Rice",
        variety: "Common",
        grade: "FAQ",
      });

      let catalogueMode = "available";

      const provider = createServer((req, res) => {
        req.resume();
        res.setHeader("Content-Type", "application/json");

        const url = new URL(req.url, "http://localhost");

        if (url.pathname === "/commodity/catalogue") {
          if (catalogueMode === "outage") {
            res.statusCode = 503;
            return res.end(
              JSON.stringify({
                status: "unavailable",
              }),
            );
          }

          return res.end(
            JSON.stringify({
              status: "available",
              commodities: catalogueMode === "malformed" ? [123] : ["Tomato", "Rice", "Rice", "Onion"],
              source: "Controlled catalogue fixture",
            }),
          );
        }

        if (url.pathname === "/commodity") {
          if (
            url.searchParams.get("crop") !== "Rice" ||
            url.searchParams.get("district") !== "Madurai" ||
            url.searchParams.get("date") !== "2025-02-11"
          ) {
            res.statusCode = 400;
            return res.end(
              JSON.stringify({
                status: "unavailable",
                reason: "Unexpected fixture query",
              }),
            );
          }

          return res.end(
            JSON.stringify({
              status: "available",
              unit: "INR/quintal",
              source: "Controlled historical fixture",
              records: [
                {
                  state: "Tamil Nadu",
                  district: "Madurai",
                  market: "Test fixture market",
                  commodity: "Rice",
                  variety: "Common",
                  grade: "FAQ",
                  observed_date: "2025-02-11",
                  min_price: 2400,
                  modal_price: 2600,
                  max_price: 2800,
                },
              ],
            }),
          );
        }

        res.statusCode = 404;
        res.end(JSON.stringify({ status: "unavailable" }));
      });

      await new Promise((resolve) => provider.listen(0, "127.0.0.1", resolve));

      const previous = process.env.INTELLIGENCE_URL;

      process.env.INTELLIGENCE_URL = "http://127.0.0.1:" + provider.address().port;

      try {
        await t.test("Catalogue requires authentication and validates filters", async () => {
          const denied = await request(root + "/catalogue");
          assert.equal(denied.status, 401);

          assert.equal((await get("/catalogue?state=")).status, 400);

          assert.equal((await get("/catalogue?unexpected=true")).status, 400);
        });

        await t.test("Catalogue sorts and deduplicates provider commodities", async () => {
          const result = await get("/catalogue");

          assert.equal(result.status, 200);
          assert.equal(result.data.data.mode, "provider");
          assert.equal(result.data.data.count, 3);

          assert.deepEqual(result.data.data.commodities, ["Onion", "Rice", "Tomato"]);
        });

        await t.test("Catalogue rejects malformed data and supports saved fallback", async () => {
          catalogueMode = "malformed";

          assert.equal((await get("/catalogue")).status, 502);

          catalogueMode = "outage";

          const saved = await get("/catalogue");

          assert.equal(saved.status, 200);
          assert.equal(saved.data.data.mode, "saved_fallback");
          assert.deepEqual(saved.data.data.commodities, ["Rice"]);

          const absent = await get("/catalogue?state=Unknown");

          assert.equal(absent.data.data.status, "unavailable");
          assert.deepEqual(absent.data.data.commodities, []);

          catalogueMode = "available";
        });

        await t.test("Historical provider retrieval persists the requested observation", async () => {
          const query = new URLSearchParams({
            commodity: "Rice",
            district: "Madurai",
            date: "2025-02-11",
          });

          const result = await get("/prices?" + query);

          assert.equal(result.status, 200);
          assert.equal(result.data.data.mode, "provider");
          assert.equal(result.data.data.records.length, 1);
          assert.equal(result.data.data.records[0].modal_price, 2600);
          assert.equal(result.data.data.records[0].modal_inr_per_kg, 26);

          const history = await get("/history?" + query);

          assert.equal(history.data.data.records.length, 1);
          assert.equal(history.data.data.records[0].observed_date, "2025-02-11");
        });

        await t.test("Statistics return exact observed series and coverage", async () => {
          const result = await get("/statistics?" + exact);
          const stats = result.data.data;

          assert.equal(result.status, 200);
          assert.equal(stats.status, "available");
          assert.equal(stats.reported_dates, 2);
          assert.equal(stats.calendar_span_days, 2);
          assert.equal(stats.missing_dates, 0);
          assert.equal(stats.coverage_percent, 100);
          assert.equal(stats.minimum_modal_price, 2400);
          assert.equal(stats.maximum_modal_price, 2600);
          assert.equal(stats.mean_modal_price, 2500);
          assert.equal(stats.median_modal_price, 2500);
          assert.equal(stats.forecast_ready, false);
          assert.equal(stats.additional_dates_required, 28);
          assert.equal(stats.observation_limit, 500);
          assert.equal(stats.limit_reached, false);
        });

        await t.test("Statistics reject incomplete filters and report absent series", async () => {
          assert.equal((await get("/statistics?commodity=Rice")).status, 400);

          const missing = new URLSearchParams(exact);
          missing.set("market", "Nonexistent fixture market");

          const result = await get("/statistics?" + missing);

          assert.equal(result.status, 200);
          assert.equal(result.data.data.status, "unavailable");
        });
      } finally {
        if (previous === undefined) {
          delete process.env.INTELLIGENCE_URL;
        } else {
          process.env.INTELLIGENCE_URL = previous;
        }

        await new Promise((resolve) => provider.close(resolve));
      }
    });
    await t.test("Commodity request budget is enforced", async () => {
      const statuses = [];

      for (let i = 0; i < 31; i++) {
        const result = await request(
          "/intelligence/commodity/history?commodity=Rice",
          "GET",
          undefined,
          farmer.cookie,
        );

        statuses.push(result.status);

        if (result.status === 429) {
          assert.equal(result.data.success, false);
          assert.match(result.data.message, /Too many commodity requests/i);
          break;
        }

        assert.equal(result.status, 200);
      }

      assert.equal(statuses.at(-1), 429);
    });
    await t.test("Sign-out invalidates only the current session", async () => {
      const login = await request("/users/login", "POST", { email: other.email, password });
      const second = login.cookie.split(";")[0];
      const logout = await request("/users/logout", "POST", {}, other.cookie);
      assert.equal(logout.status, 200);
      assert.match(logout.cookie, /Expires=Thu, 01 Jan 1970/i);
      assert.equal((await request("/users/me", "GET", undefined, other.cookie)).status, 401);
      assert.equal((await request("/users/me", "GET", undefined, second)).status, 200);
    });
    await t.test(
      "Recovery outbox encrypts, retries and reclaims expired leases exactly once per claim",
      async () => {
        const { queueRecovery, deliverOne } = require("../services/recoveryOutbox");
        const { createToken } = require("../services/tokenService");
        const user = await User.findById(trader.id);
        const issued = createToken(10);
        const jobId = await queueRecovery(user, "verification", issued);
        const options = { userId: user.id, jobId };
        const path = "mailOutbox.verification";
        const read = () => User.findById(user.id).select("+mailOutbox").lean();
        const first = (await read()).mailOutbox.verification;
        assert.ok(first.encrypted && !first.encrypted.includes(issued.token));
        const failed = await deliverOne("verification", {
          ...options,
          sender: async () => ({ sent: false }),
        });
        assert.equal(failed.status, "pending");
        assert.equal(await deliverOne("verification", options), null);
        await User.updateOne(
          { _id: user.id },
          { $set: { [path + ".status"]: "processing", [path + ".leaseUntil"]: new Date(Date.now() - 1000) } },
        );
        let sends = 0;
        const sender = async () => {
          sends++;
          return { sent: true };
        };
        const results = await Promise.all([
          deliverOne("verification", { ...options, sender }),
          deliverOne("verification", { ...options, sender }),
        ]);
        assert.equal(sends, 1);
        assert.equal(results.filter((result) => result?.sent).length, 1);
        const finished = (await read()).mailOutbox.verification;
        assert.equal(finished.status, "sent");
        assert.equal(finished.encrypted, undefined);
      },
    );
    await t.test(
      "Pending recovery survives process exit and delivers through a replacement Mailpit worker",
      async () => {
        const { spawnSync } = require("node:child_process");
        const email = prefix + "-restart@example.test";
        const user = await User.create({
          name: "Recovery restart test",
          email,
          password,
          role: "farmer",
          isVerified: true,
        });
        function run(worker) {
          const script = `
          const mongoose=require('mongoose');
          const User=require('./models/User');
          const outbox=require('./services/recoveryOutbox');
          const { createToken }=require('./services/tokenService');
          const sleep=require('node:timers/promises').setTimeout;
          (async()=>{
            if(!/\\/agrivision_test_[a-f0-9]{16}$/.test(process.env.MONGO_URI)) throw new Error();
            await mongoose.connect(process.env.MONGO_URI,{serverSelectionTimeoutMS:3000});
            const id=process.argv[1];
            if(process.argv[2]==='queue'){
              if(!await outbox.queueRecovery(await User.findById(id),'reset',createToken(15)))throw new Error();
            }else{
              const stop=outbox.startRecoveryWorker();
              try{
                for(let i=0;i<48;i++){
                  const user=await User.findById(id).select('+mailOutbox');
                  if(user?.mailOutbox?.reset?.status==='sent')return;
                  await sleep(150);
                }
                throw new Error();
              }finally{stop();}
            }
          })().catch(()=>{process.exitCode=1}).finally(()=>mongoose.disconnect());
        `;
          const child = spawnSync(process.execPath, ["-e", script, user.id, worker], {
            cwd: require("node:path").resolve(__dirname, ".."),
            env: {
              ...process.env,
              MONGO_URI: "mongodb://127.0.0.1:27017/" + dbName,
              EMAIL_ENABLED: "true",
              EMAIL_MODE: "mailpit",
            },
            stdio: "ignore",
            windowsHide: true,
            timeout: 12000,
          });
          assert.equal(child.status, 0, "Isolated recovery " + worker + " process should exit successfully");
        }
        run("queue");
        const pending = (await User.findById(user.id).select("+mailOutbox +passwordResetHash")).toObject();
        assert.equal(pending.mailOutbox.reset.status, "pending");
        assert.ok(pending.mailOutbox.reset.encrypted);
        run("worker");
        const token = await mailToken(email, "reset-password");
        assert.equal(
          require("../services/tokenService").hashToken(token) === pending.passwordResetHash,
          true,
        );
        const sent = (await User.findById(user.id).select("+mailOutbox")).mailOutbox.reset;
        assert.equal(sent.status, "sent");
        assert.equal(sent.attempts, 1);
        assert.equal(Boolean(sent.encrypted), false);
      },
    );
    await t.test("Verification resend replaces older tokens and expired tokens are rejected", async () => {
      const first = await mailToken(trader.email, "verify-email");
      assert.equal((await request("/users/resend-verification", "POST", {}, trader.cookie)).status, 200);
      const second = await mailToken(trader.email, "verify-email", first);
      assert.notEqual(second, first);
      assert.equal((await request("/users/verify-email", "POST", { token: first })).status, 400);
      await User.updateOne(
        { _id: trader.id },
        { $set: { emailVerificationExpires: new Date(Date.now() - 60000) } },
      );
      assert.equal((await request("/users/verify-email", "POST", { token: second })).status, 400);
    });
    await t.test("Mailpit verification and reset tokens work once and reset revokes sessions", async () => {
      const verification = await mailToken(farmer.email, "verify-email");
      const row = await User.findById(farmer.id).select("+emailVerificationHash");
      assert.ok(row.emailVerificationHash && row.emailVerificationHash !== verification);
      assert.equal((await request("/users/verify-email", "POST", { token: verification })).status, 200);
      assert.equal((await request("/users/verify-email", "POST", { token: verification })).status, 400);
      const response = await request("/users/forgot-password", "POST", { email: farmer.email });
      const unknown = await request("/users/forgot-password", "POST", { email: "absent-" + farmer.email });
      assert.deepEqual(response.data, unknown.data);
      const reset = await mailToken(farmer.email, "reset-password");
      const body = { token: reset, password: randomBytes(18).toString("hex") };
      assert.equal((await request("/users/reset-password", "POST", body)).status, 200);
      assert.equal((await request("/users/reset-password", "POST", body)).status, 400);
      assert.equal((await request("/users/me", "GET", undefined, farmer.cookie)).status, 401);
      assert.equal((await request("/users/forgot-password", "POST", { email: farmer.email })).status, 202);
      const expired = await mailToken(farmer.email, "reset-password", reset);
      await User.updateOne(
        { _id: farmer.id },
        { $set: { passwordResetExpires: new Date(Date.now() - 1000) } },
      );
      assert.equal((await request("/users/reset-password", "POST", { ...body, token: expired })).status, 400);
    });
    await t.test("Recovery request budget is enforced", async () => {
      const email = "no-account-" + prefix + "@example.test";
      const results = [];
      for (let i = 0; i < 6; i++)
        results.push((await request("/users/forgot-password", "POST", { email })).status);
      assert.equal(results.at(-1), 429);
      assert.ok(results.every((status) => status === 202 || status === 429));
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
