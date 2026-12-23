const mongoose = require("mongoose");
const schema = new mongoose.Schema(
  {
    _id: String,
    sourceId: { type: String, required: true, index: true },
    requestHash: String,
    kind: { type: String, enum: ["snapshot", "source_state"], default: "snapshot" },
    slot: { type: Number, index: { unique: true, sparse: true } },
    payload: { type: mongoose.Schema.Types.Mixed, required: true, select: false },
    checksum: String,
    bytes: Number,
    retrievedAt: Date,
    expiresAt: Date,
    retainUntil: { type: Date, index: { expires: 0 } },
    lastSuccessAt: Date,
    checkpoint: { type: mongoose.Schema.Types.Mixed },
    failureCode: String,
    lastFailureAt: Date,
  },
  { timestamps: true },
);
module.exports = mongoose.model("ProviderSnapshot", schema);
