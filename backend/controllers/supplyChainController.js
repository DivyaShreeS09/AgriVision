const CropListing = require("../models/CropListing");
const { Types } = require("mongoose");
const { traceOrder } = require("../services/supplyChain");
const { sampleSteps } = require("../services/demo");

exports.recordInspection = async (req, res, next) => {
  try {
    const orderId = new Types.ObjectId(req.params.id);
    const userId = new Types.ObjectId(req.user.id);
    const seller = req.user.role === "farmer";

    const field = seller ? "sellerInspection" : "buyerInspection";

    const order = {
      _id: orderId,
      status: seller ? "reserved" : "received",
      [field]: { $exists: false },
      ...(seller ? {} : { buyerId: userId }),
    };

    const inspection = {
      condition: req.body.condition,
      notes: req.body.notes,
      at: new Date(),
    };

    const result = await CropListing.updateOne(
      {
        ...(seller ? { farmerId: userId } : {}),
        orders: { $elemMatch: order },
      },
      {
        $set: {
          ["orders.$." + field]: inspection,
        },
      },
      { runValidators: true },
    );

    if (!result.modifiedCount) {
      return res.status(409).json({
        success: false,
        message: "Inspection cannot be recorded for this order or state",
      });
    }

    res.status(201).json({
      success: true,
      simulation: true,
      data: inspection,
    });
  } catch (error) {
    next(error);
  }
};

exports.getTrace = async (req, res, next) => {
  try {
    const orderId = new Types.ObjectId(req.params.id);
    const userId = new Types.ObjectId(req.user.id);

    const rows = await CropListing.aggregate([
      { $match: { "orders._id": orderId } },
      { $unwind: "$orders" },
      {
        $match: {
          "orders._id": orderId,
          $or: [{ farmerId: userId }, { "orders.buyerId": userId }],
        },
      },
      { $limit: 1 },
      {
        $project: {
          cropName: 1,
          harvestDate: 1,
          qualityGrade: 1,
          createdAt: 1,
          delistedAt: 1,
          order: "$orders",
        },
      },
    ]);

    if (!rows.length) {
      return res.status(404).json({
        success: false,
        message: "Order trace not found",
      });
    }

    const row = rows[0];
    if (req.demo) {
      const steps = sampleSteps(row.order.events, row.createdAt);
      row.order.events = steps.events;
      row.createdAt = steps.listed;
    }

    res.json({
      success: true,
      data: traceOrder(row, row.order),
    });
  } catch (error) {
    next(error);
  }
};
