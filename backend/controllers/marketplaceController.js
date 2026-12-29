const CropListing = require("../models/CropListing");
const Farm = require("../models/Farm");
const { Types } = require("mongoose");
const { sameSide, sampleSteps } = require("../services/demo");
const { sendNotification } = require("../services/notificationService");
exports.createListing = async (req, res, next) => {
  try {
    if (!(await Farm.exists({ _id: req.body.farmId, farmerId: req.user.id })))
      return res.status(404).json({ success: false, message: "Farm not found" });
    const listing = await CropListing.create({
      ...req.body,
      farmerId: req.user.id,
      unit: "kg",
      currency: "INR",
    });
    res.status(201).json({ success: true, data: listing });
  } catch (error) {
    next(error);
  }
};
exports.getAllListings = async (req, res, next) => {
  try {
    const { limit, page } = req.validated.query;
    const listings = await CropListing.find({ status: "available", ...sameSide(req) })
      .populate("farmerId", "name")
      .populate("farmId", "farmName")
      .sort({ _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit);
    res.json({ success: true, data: listings });
  } catch (error) {
    next(error);
  }
};
exports.buyCrop = async (req, res, next) => {
  try {
    const { listingId, quantityToBuy, requestId } = req.body;
    const buyerId = req.user._id;
    const listing = await CropListing.findOne({
      _id: listingId,
      unit: "kg",
      farmerId: { $ne: buyerId },
    }).select("+orders");
    if (!listing) return res.status(404).json({ success: false, message: "Eligible listing not found" });
    const existing = () =>
      listing.orders.find((order) => order.requestId === requestId && order.buyerId.equals(buyerId));
    if (existing()) {
      if (existing().quantityKg !== quantityToBuy)
        return res
          .status(409)
          .json({ success: false, message: "Request ID already used with different quantity" });
      return res.json({ success: true, simulation: true, data: existing() });
    }
    const totalPaise = Math.round(listing.pricePerUnit * 100) * quantityToBuy;
    if (!Number.isSafeInteger(totalPaise))
      return res.status(400).json({ success: false, message: "Order total is too large" });
    const entry = {
      _id: new Types.ObjectId(),
      buyerId,
      requestId,
      quantityKg: quantityToBuy,
      totalPaise,
      status: "reserved",
      events: [{ status: "reserved", at: new Date(), inventoryDeltaKg: -quantityToBuy }],
    };
    const updated = await CropListing.findOneAndUpdate(
      {
        _id: listingId,
        unit: "kg",
        farmerId: { $ne: buyerId },
        status: "available",
        pricePerUnit: listing.pricePerUnit,
        quantity: { $gte: quantityToBuy },
        "orders.499": { $exists: false },
        orders: { $not: { $elemMatch: { buyerId, requestId } } },
      },
      [
        {
          $set: {
            quantity: { $subtract: ["$quantity", quantityToBuy] },
            orders: { $concatArrays: [{ $ifNull: ["$orders", []] }, [{ $literal: entry }]] },
          },
        },
        { $set: { status: { $cond: [{ $eq: ["$quantity", 0] }, "sold", "available"] } } },
      ],
      { updatePipeline: true },
    );
    if (!updated) {
      const latest = await CropListing.findOne({
        _id: listingId,
        orders: { $elemMatch: { buyerId, requestId } },
      }).select("+orders");
      const retry = latest?.orders.find(
        (order) => order.requestId === requestId && order.buyerId.equals(buyerId),
      );
      if (retry?.quantityKg === quantityToBuy)
        return res.json({ success: true, simulation: true, data: retry });
      return res.status(409).json({ success: false, message: "Listing inventory or request has changed" });
    }
    await sendNotification(listing.farmerId, "A simulated order was reserved for " + listing.cropName);
    return res.status(201).json({ success: true, simulation: true, data: entry });
  } catch (error) {
    next(error);
  }
};

exports.getOrders = async (req, res, next) => {
  try {
    const user = req.user._id;
    const data = await CropListing.aggregate([
      { $match: { $or: [{ farmerId: user }, { "orders.buyerId": user }] } },
      { $unwind: "$orders" },
      { $match: { $or: [{ farmerId: user }, { "orders.buyerId": user }] } },
      { $sort: { "orders._id": -1 } },
      { $limit: 100 },
      { $project: { cropName: 1, farmerId: 1, order: "$orders" } },
    ]);
    if (req.demo)
      for (const { order } of data) order.events = sampleSteps(order.events).events;
    res.json({ success: true, simulation: true, data });
  } catch (error) {
    next(error);
  }
};

exports.advanceOrder = async (req, res, next) => {
  try {
    const id = new Types.ObjectId(req.params.id);
    const status = req.body.status;
    const seller = status === "dispatched";
    const order = {
      _id: id,
      status: seller ? "reserved" : "dispatched",
      ...(seller ? {} : { buyerId: req.user._id }),
    };
    const result = await CropListing.updateOne(
      {
        ...(seller ? { farmerId: req.user._id } : {}),
        orders: { $elemMatch: order },
      },
      { $set: { "orders.$.status": status }, $push: { "orders.$.events": { status, at: new Date() } } },
    );
    if (
      !result.modifiedCount &&
      !(await CropListing.exists({
        ...(seller ? { farmerId: req.user._id } : {}),
        orders: {
          $elemMatch: { _id: id, "events.status": status, ...(seller ? {} : { buyerId: req.user._id }) },
        },
      }))
    )
      return res
        .status(409)
        .json({ success: false, message: "Order cannot move to that state for this account" });
    res.json({ success: true, simulation: true, data: { status } });
  } catch (error) {
    next(error);
  }
};

exports.delist = async (req, res, next) => {
  try {
    const listing = { _id: req.params.id, farmerId: req.user._id };
    const result = await CropListing.updateOne(
      { ...listing, status: "available" },
      { $set: { status: "delisted", delistedAt: new Date() } },
    );
    if (!result.modifiedCount && !(await CropListing.exists({ ...listing, status: "delisted" })))
      return res.status(404).json({ success: false, message: "Owned available listing not found" });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
};

// One document holds the reservation, event history and listing stock.
exports.cancelOrder = async (req, res, next) => {
  try {
    const orderId = new Types.ObjectId(req.params.id);
    const actorId = req.user._id;
    const scoped = (status) => ({
      $or: [
        { farmerId: actorId, orders: { $elemMatch: { _id: orderId, status } } },
        { orders: { $elemMatch: { _id: orderId, buyerId: actorId, status } } },
      ],
    });
    const canceledAt = new Date();
    const previous = await CropListing.findOneAndUpdate(
      { unit: "kg", ...scoped("reserved") },
      [
        {
          $set: {
            quantity: {
              $add: [
                "$quantity",
                {
                  $let: {
                    vars: {
                      order: {
                        $arrayElemAt: [
                          {
                            $filter: {
                              input: "$orders",
                              as: "order",
                              cond: { $eq: ["$$order._id", orderId] },
                            },
                          },
                          0,
                        ],
                      },
                    },
                    in: "$$order.quantityKg",
                  },
                },
              ],
            },
            status: { $cond: [{ $eq: ["$status", "sold"] }, "available", "$status"] },
            orders: {
              $map: {
                input: "$orders",
                as: "order",
                in: {
                  $cond: [
                    { $eq: ["$$order._id", orderId] },
                    {
                      $mergeObjects: [
                        "$$order",
                        {
                          status: "cancelled",
                          events: {
                            $concatArrays: [
                              { $ifNull: ["$$order.events", []] },
                              [
                                {
                                  status: "cancelled",
                                  at: canceledAt,
                                  actorId,
                                  inventoryDeltaKg: "$$order.quantityKg",
                                },
                              ],
                            ],
                          },
                        },
                      ],
                    },
                    "$$order",
                  ],
                },
              },
            },
          },
        },
      ],
      { updatePipeline: true },
    ).select("+orders");
    if (!previous && !(await CropListing.exists({ unit: "kg", ...scoped("cancelled") }))) {
      return res
        .status(409)
        .json({ success: false, message: "Only parties to a reserved order may cancel before dispatch" });
    }
    if (previous) {
      const order = previous.orders.find((item) => item._id.equals(orderId));
      const recipient = previous.farmerId.equals(actorId) ? order.buyerId : previous.farmerId;
      await sendNotification(recipient, "A simulated reservation was cancelled for " + previous.cropName);
    }
    res.json({ success: true, simulation: true, data: { status: "cancelled" } });
  } catch (error) {
    next(error);
  }
};
