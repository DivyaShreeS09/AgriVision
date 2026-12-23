const mongoose = require("mongoose");

const InspectionSchema = new mongoose.Schema(
  {
    condition: {
      type: String,
      enum: ["satisfactory", "damaged", "mixed", "not_assessed"],
      required: true,
    },
    notes: { type: String, maxlength: 500, default: "" },
    at: { type: Date, required: true },
  },
  { _id: false },
);

const OrderSchema = new mongoose.Schema({
  sellerInspection: { type: InspectionSchema, default: undefined },
  buyerInspection: { type: InspectionSchema, default: undefined },

  buyerId: { type: mongoose.Schema.Types.ObjectId, required: true },
  requestId: { type: String, required: true },
  quantityKg: { type: Number, required: true },
  totalPaise: { type: Number, required: true },
  status: { type: String, enum: ["reserved", "dispatched", "received", "cancelled"], default: "reserved" },
  events: [
    {
      _id: false,
      status: String,
      at: Date,
      actorId: mongoose.Schema.Types.ObjectId,
      inventoryDeltaKg: Number,
    },
  ],
});

const CropListingSchema = new mongoose.Schema({
  orders: { type: [OrderSchema], select: false },
  farmerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  farmId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Farm",
    required: true,
  },
  unit: { type: String, enum: ["kg"] },
  currency: { type: String, enum: ["INR"] },
  simulation: { type: Boolean, default: true },
  cropName: {
    type: String,
    required: true,
  },
  quantity: {
    type: Number,
    required: true, // e.g. in Tons or KG
  },
  qualityGrade: {
    type: String,
    enum: ["A", "B", "C"],
    default: "A",
  },
  pricePerUnit: {
    type: Number,
    required: true, // in INR
  },
  status: {
    type: String,
    enum: ["available", "sold", "delisted"],
    default: "available",
  },
  delistedAt: Date,
  harvestDate: {
    type: Date,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

CropListingSchema.index({ status: 1, _id: -1 });

module.exports = mongoose.model("CropListing", CropListingSchema);
