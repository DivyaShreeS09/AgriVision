const Auction = require("../models/Auction");
const Farm = require("../models/Farm");
const { sameSide, sampleTimetable } = require("../services/demo");
const { sendNotification } = require("../services/notificationService");
exports.createAuction = async (req, res, next) => {
  try {
    if (!(await Farm.exists({ _id: req.body.farmId, farmerId: req.user.id })))
      return res.status(404).json({ success: false, message: "Farm not found" });
    const now = new Date();
    if (new Date(req.body.endTime) <= now)
      return res.status(400).json({ success: false, message: "End time must be in the future" });
    const auction = await Auction.create({
      ...req.body,
      farmerId: req.user.id,
      currentHighestBid: req.body.startingBid,
      status: new Date(req.body.startTime) <= now ? "active" : "upcoming",
      simulation: true,
      unit: "kg",
      currency: "INR",
    });
    res.status(201).json({ success: true, data: auction });
  } catch (error) {
    next(error);
  }
};
async function advance() {
  const now = new Date();
  await Auction.updateMany(
    { status: { $in: ["upcoming", "active"] }, endTime: { $lte: now } },
    { $set: { status: "completed" } },
  );
  await Auction.updateMany(
    { status: "upcoming", startTime: { $lte: now }, endTime: { $gt: now } },
    { $set: { status: "active" } },
  );
}
exports.getAllAuctions = async (req, res, next) => {
  try {
    await advance();
    const { page, limit } = req.validated.query;
    // An archived auction stays visible to its seller and its highest bidder only.
    const data = await Auction.find({
      status: { $in: ["upcoming", "active", "completed"] },
      ...sameSide(req),
      $or: [{ archivedAt: null }, { farmerId: req.user.id }, { highestBidderId: req.user.id }],
    })
      .populate("farmerId", "name")
      .populate("highestBidderId", "name")
      .sort({ _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit);
    res.json({ success: true, simulation: true, data: req.demo ? sampleTimetable(data) : data });
  } catch (error) {
    next(error);
  }
};
exports.placeBid = async (req, res, next) => {
  try {
    const now = new Date(),
      { bidAmount } = req.body;
    // One document compare-and-update prevents a delayed lower bid overwriting a higher bid.
    const previous = await Auction.findOneAndUpdate(
      {
        _id: req.params.id,
        farmerId: { $ne: req.user._id },
        status: { $in: ["upcoming", "active"] },
        startTime: { $lte: now },
        endTime: { $gt: now },
        currentHighestBid: { $lt: bidAmount },
      },
      { $set: { status: "active", currentHighestBid: bidAmount, highestBidderId: req.user._id } },
    );
    if (!previous)
      return res.status(409).json({
        success: false,
        message: "Bid conflicts with auction time, ownership, state or current highest bid",
      });
    const data = await Auction.findById(req.params.id);
    // Broadcast only public listing fields; no bidder identity.
    req.io
      ?.to("auction:" + req.params.id)
      .emit("newBid", { auctionId: req.params.id, currentHighestBid: data.currentHighestBid });
    await sendNotification(previous.farmerId, "A simulated bid was recorded for " + previous.cropName);
    if (previous.highestBidderId && String(previous.highestBidderId) !== req.user.id)
      await sendNotification(
        previous.highestBidderId,
        "A higher simulated bid was recorded for " + previous.cropName,
      );
    res.json({
      success: true,
      simulation: true,
      message: "Simulated bid recorded; no payment or funds reservation",
      data,
    });
  } catch (error) {
    next(error);
  }
};
exports.cancelAuction = async (req, res, next) => {
  try {
    const data = await Auction.findOneAndUpdate(
      {
        _id: req.params.id,
        farmerId: req.user.id,
        status: { $in: ["upcoming", "active"] },
        highestBidderId: null,
      },
      { $set: { status: "cancelled" } },
      { returnDocument: "after" },
    );
    if (!data)
      return res
        .status(409)
        .json({ success: false, message: "Only an owner may cancel an unbid open auction" });
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};
exports.archiveAuction = async (req, res, next) => {
  try {
    await advance();
    const data = await Auction.findOneAndUpdate(
      { _id: req.params.id, farmerId: req.user.id, status: "completed", archivedAt: null },
      { $set: { archivedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!data)
      return res
        .status(409)
        .json({ success: false, message: "Only an owner may archive a completed auction" });
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};
