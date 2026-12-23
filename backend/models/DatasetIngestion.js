const mongoose = require("mongoose");
const schema = new mongoose.Schema(
  {
    sourceId: { type: String, required: true },
    artifactSha256: { type: String, required: true },
    normalizedSha256: String,
    sourceUrl: { type: String, required: true },
    license: String,
    permissionStatus: { type: String, enum: ["unverified", "authorized"], default: "unverified" },
    version: String,
    observationYears: [Number],
    coverage: [String],
    units: mongoose.Schema.Types.Mixed,
    recordCount: Number,
    recordKind: { type: String, enum: ["extracted_cells", "normalized_rows"] },
    validationState: { type: String, enum: ["review_only", "validated"], default: "review_only" },
    checkpoint: { type: mongoose.Schema.Types.Mixed },
    retrievedAt: Date,
  },
  { timestamps: true },
);
schema.index({ sourceId: 1, artifactSha256: 1 }, { unique: true });
module.exports = mongoose.model("DatasetIngestion", schema);
