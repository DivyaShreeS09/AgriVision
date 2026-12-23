const { Schema, model } = require("mongoose");
const device = new Schema(
  {
    farmId: { type: Schema.Types.ObjectId, required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, required: true },
    slot: Number,
    name: String,
    quantity: String,
    unit: String,
    keyHash: { type: String, select: false },
    active: { type: Boolean, default: true },
    count: { type: Number, default: 0 },
    calibration: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);
device.index({ farmId: 1, slot: 1 }, { unique: true });
const reading = new Schema(
  {
    deviceId: { type: Schema.Types.ObjectId, required: true },
    farmId: { type: Schema.Types.ObjectId, required: true, index: true },
    sampleId: { type: String, required: true },
    requestHash: String,
    slot: Number,
    observedAt: { type: Date, required: true },
    receivedAt: Date,
    quantity: String,
    unit: String,
    value: Number,
    periodMinutes: Number,
    calibration: Schema.Types.Mixed,
  },
  { versionKey: false },
);
reading.index({ deviceId: 1, sampleId: 1 }, { unique: true });
reading.index({ deviceId: 1, slot: 1 }, { unique: true });
reading.index({ farmId: 1, observedAt: -1, _id: -1 });
module.exports = {
  Device: model("FieldSensorDevice", device),
  Measurement: model("FieldSensorMeasurement", reading),
};
