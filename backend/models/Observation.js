const mongoose = require("mongoose");
const schema = new mongoose.Schema(
  {
    farmId: { type: mongoose.Schema.Types.ObjectId, ref: "Farm", required: true, index: true },
    itemId: { type: String, required: true },
    sensor: { type: String, required: true },
    acquiredAt: { type: Date, required: true },
    processedAt: { type: Date, required: true },
    provider: { type: String, required: true },
    resolutionM: { type: Number, required: true },
    validCoverage: { type: Number, required: true, min: 0, max: 1 },
    qualityFlags: [String],
    spatialState: { type: String, enum: ["expected", "empty"] },
    result: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);
schema.index({ farmId: 1, sensor: 1, itemId: 1 }, { unique: true });
schema.index({ farmId: 1, acquiredAt: -1, _id: -1 });
module.exports = mongoose.model("Observation", schema);
