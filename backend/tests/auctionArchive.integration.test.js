const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const mongoose = require("mongoose");
const Auction = require("../models/Auction");
require("../models/User");
const auctions = require("../controllers/auctionController");
const { authorize } = require("../middleware/authMiddleware");

test("A seller can take a finished auction off the public list without losing its record", async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/agrivision_test_" + randomBytes(8).toString("hex"), {
    serverSelectionTimeoutMS: 4000,
  });
  try {
    const [seller, bidder, visitor, farmId] = Array.from({ length: 4 }, () =>
      String(new mongoose.Types.ObjectId()),
    );
    const auction = await Auction.create({
      farmerId: seller,
      farmId,
      cropName: "Rice",
      quantity: 20,
      startingBid: 100,
      currentHighestBid: 140,
      highestBidderId: bidder,
      status: "active",
      startTime: new Date(Date.now() - 1000),
      endTime: new Date(Date.now() + 60000),
    });
    const call = async (handler, id) => {
      const reply = { status: 200 },
        res = { status: (code) => ((reply.status = code), res), json: (body) => (reply.body = body) };
      const req = {
        params: { id: auction.id },
        user: { id, role: "trader" },
        validated: { query: { page: 1, limit: 50 } },
      };
      await handler(req, res, (error) => assert.ifError(error));
      return reply;
    };
    const listed = async (id) => (await call(auctions.getAllAuctions, id)).body.data.length === 1;

    assert.equal((await call(authorize("farmer"), bidder)).status, 403);
    assert.equal((await call(auctions.archiveAuction, seller)).status, 409, "an open auction stays public");
    await Auction.updateOne({ _id: auction.id }, { $set: { endTime: new Date() } });
    assert.equal((await call(auctions.archiveAuction, visitor)).status, 409, "only the seller may archive");
    assert.equal(await listed(visitor), true);

    const before = await Auction.findById(auction.id).lean();
    assert.equal((await call(auctions.archiveAuction, seller)).status, 200);
    assert.equal(await listed(visitor), false);
    assert.equal(await listed(seller), true);
    assert.equal(await listed(bidder), true, "the highest bidder keeps the record");
    const { archivedAt, ...kept } = await Auction.findById(auction.id).lean();
    assert.ok(archivedAt);
    assert.deepEqual({ ...kept, archivedAt: null }, before);
  } finally {
    if (/^agrivision_test_/.test(mongoose.connection.name)) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
