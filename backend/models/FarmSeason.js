const { Schema, model } = require("mongoose");
const event = new Schema(
  {
    requestId: { type: String, required: true },
    requestHash: String,
    kind: { type: String, required: true },
    date: { type: String, required: true },
    note: String,
    category: String,
    costClass: String,
    amountPaise: Number,
    quantity: Number,
    unit: String,
    quality: String,
    recordedAt: { type: Date, required: true },
    voidedAt: Date,
    voidReason: String,
    photo: { type: Buffer, select: false },
    photoSha256: String,
    photoMime: String,
    photoWidth: Number,
    photoHeight: Number,
    photoRecordedAt: Date,
  },
  { _id: true },
);
const schema = new Schema(
  {
    farmId: { type: Schema.Types.ObjectId, ref: "Farm", required: true, index: true },
    requestId: { type: String, required: true },
    requestHash: String,
    name: { type: String, required: true },
    plotId: { type: Schema.Types.ObjectId, ref: "FarmPlot", default: null },
    previousSeasonId: { type: Schema.Types.ObjectId, ref: "FarmSeason", default: null },
    startDate: { type: String, required: true },
    endDate: String,
    mode: String,
    crops: [
      {
        _id: false,
        crop: String,
        variety: String,
        plantingDate: String,
        stageDurations: [Number],
        floodedRiceReference: Boolean,
      },
    ],
    areaHa: { type: Number, required: true },
    areaSource: String,
    status: { type: String, enum: ["open", "closed"], default: "open" },
    revision: { type: Number, default: 0 },
    expensesComplete: { type: Boolean, default: false },
    receiptsComplete: { type: Boolean, default: false },
    events: { type: [event], default: [] },
    photoBytes: { type: Number, default: 0 },
    closedAt: Date,
    closureRequestId: String,
    closureHash: String,
  },
  { timestamps: true },
);
schema.index({ farmId: 1, requestId: 1 }, { unique: true });
schema.index({ farmId: 1, startDate: -1, _id: -1 });
module.exports = model("FarmSeason", schema);
