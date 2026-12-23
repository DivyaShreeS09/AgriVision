const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  state: { type: String, required: true },
  district: { type: String, required: true },
  market: { type: String, required: true },
  commodity: { type: String, required: true },
  variety: { type: String, required: true },
  grade: { type: String, required: true },
  observed_date: { type: String, required: true },
  min_price: { type: Number, required: true },
  modal_price: { type: Number, required: true },
  max_price: { type: Number, required: true },
  retrievedAt: { type: Date, required: true },
  persistedAt: Date,
  ingestionId: { type: mongoose.Schema.Types.ObjectId, ref: "DatasetIngestion" },
  source: { type: String },
  source_url: { type: String },
  license: { type: String },
  attribution: { type: String },
  source_version: { type: String },
  provider_retrieved_at: { type: String },
});
schema.index(
  { state: 1, commodity: 1, district: 1, market: 1, variety: 1, grade: 1, observed_date: -1 },
  { unique: true },
);

module.exports = mongoose.model("CommodityPrice", schema);
