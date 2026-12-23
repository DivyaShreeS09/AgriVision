const { Schema, model } = require("mongoose");
const schema = new Schema(
  {
    roomId: { type: Schema.Types.ObjectId, required: true, index: true },
    createdBy: { type: Schema.Types.ObjectId, required: true },
    requestId: String,
    requestHash: String,
    slot: Number,
    name: String,
    crop: String,
    status: { type: String, enum: ["open", "closed"], default: "open" },
    revision: { type: Number, default: 0 },
    orderRefs: { type: [String], default: [] },
    links: { type: [Schema.Types.Mixed], default: [] },
    transport: Schema.Types.Mixed,
    events: { type: [Schema.Types.Mixed], default: [] },
    simulation: { type: Boolean, default: true },
  },
  { timestamps: true },
);
schema.index({ createdBy: 1, requestId: 1 }, { unique: true });
schema.index({ roomId: 1, slot: 1 }, { unique: true });
schema.index(
  { orderRefs: 1 },
  { unique: true, partialFilterExpression: { "orderRefs.0": { $exists: true } } },
);
module.exports = model("CooperativeLot", schema);
