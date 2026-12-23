const mongoose = require("mongoose");

// One atomic, bounded preview set per saved acquisition. PNGs never enter history payloads.
const schema = new mongoose.Schema(
  {
    _id: { type: mongoose.Schema.Types.ObjectId, ref: "Observation" },
    farmId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    processedAt: Date,
    metadata: { type: mongoose.Schema.Types.Mixed, required: true },
    layers: { type: Map, of: Buffer, required: true, select: false },
  },
  { versionKey: false },
);

module.exports = mongoose.model("SatellitePreview", schema);
