const { Schema, model } = require("mongoose");
const schema = new Schema(
  {
    farmId: { type: Schema.Types.ObjectId, ref: "Farm", required: true, index: true },
    requestId: { type: String, required: true },
    requestHash: String,
    name: { type: String, required: true },
    slot: { type: Number, required: true, min: 1, max: 200 },
    location: { type: { type: String, default: "Point" }, coordinates: [Number] },
    boundaries: { type: { type: String, default: "Polygon" }, coordinates: [[[Number]]] },
    area: Number,
    areaUnit: String,
    areaSource: String,
    processingLeaseUntil: Date,
    processingToken: String,
  },
  { timestamps: true },
);
schema.index({ farmId: 1, requestId: 1 }, { unique: true });
schema.index({ farmId: 1, slot: 1 }, { unique: true });
module.exports = model("FarmPlot", schema);
