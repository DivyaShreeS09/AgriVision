const mongoose = require("mongoose");

const schema = new mongoose.Schema(
  {
    farmId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
    enabled: { type: Boolean, required: true },
    sensor: { type: String, enum: ["sentinel-2", "landsat"], required: true },
    nextAt: { type: Date, required: true },
    leaseUntil: { type: Date, default: null },
    leaseToken: String,
    collectionVersion: String,
    window: { start_date: String, end_date: String },
    pending: { type: [String], default: [] },
    skipped: { type: [String], default: [] },
    completed: { type: Number, default: 0 },
    failures: { type: Number, default: 0 },
    historyStart: Date,
    historyCursor: Date,
    catchupCursor: Date,
    catchupWindows: { type: Number, default: 0 },
    historyCompleted: { type: Boolean, default: false },
    historicalWindows: { type: Number, default: 0 },
    totalProcessed: { type: Number, default: 0 },
    lastAttemptAt: Date,
    lastCatalogueAt: Date,
    monitoringSince: Date,
    successfulDailyScans: { type: [Date], default: [] },
    lastSuccess: Date,
    lastError: String,
  },
  { timestamps: true },
);
schema.index({ enabled: 1, nextAt: 1, leaseUntil: 1 });

module.exports = mongoose.model("SatelliteCollection", schema);
