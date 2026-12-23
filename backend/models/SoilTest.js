const { Schema, model } = require("mongoose");
const schema = new Schema(
  {
    farmId: { type: Schema.Types.ObjectId, ref: "Farm", required: true },
    plotId: { type: Schema.Types.ObjectId, ref: "FarmPlot", default: null },
    requestId: { type: String, required: true },
    requestHash: String,
    slot: { type: Number, required: true, min: 1, max: 100 },
    sampleDate: { type: String, required: true },
    laboratory: String,
    reportNumber: String,
    depthCm: [Number],
    ph: Number,
    ecDsM: Number,
    organicCarbonPct: Number,
    nitrogenKgHa: Number,
    phosphorusKgHa: Number,
    potassiumKgHa: Number,
    voidedAt: Date,
    voidReason: String,
  },
  { timestamps: true },
);
schema.index({ farmId: 1, requestId: 1 }, { unique: true });
schema.index({ farmId: 1, slot: 1 }, { unique: true });
module.exports = model("SoilTest", schema);
