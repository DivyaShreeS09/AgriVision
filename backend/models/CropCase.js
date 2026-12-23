const { Schema, model } = require("mongoose");
const schema = new Schema(
  {
    farmId: { type: Schema.Types.ObjectId, required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, required: true, index: true },
    requestId: String,
    requestHash: String,
    slot: Number,
    crop: String,
    symptoms: Schema.Types.Mixed,
    photoRef: Schema.Types.Mixed,
    reviewerId: Schema.Types.ObjectId,
    reviewConsent: { type: Boolean, default: false },
    consentChangedAt: Date,
    status: { type: String, enum: ["open", "awaiting_farmer", "reviewed", "closed"], default: "open" },
    revision: { type: Number, default: 0 },
    events: { type: [Schema.Types.Mixed], default: [] },
  },
  { timestamps: true },
);
schema.index({ farmId: 1, requestId: 1 }, { unique: true });
schema.index({ farmId: 1, slot: 1 }, { unique: true });
schema.index({ reviewerId: 1, reviewConsent: 1, updatedAt: -1 });
module.exports = model("CropCase", schema);
