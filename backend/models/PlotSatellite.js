const mongoose = require("mongoose");
// Reuse the exact observation/preview schemas and processing validator. Separate
// collections avoid altering the live farm collector's unique identity/indexes.
const observation = require("./Observation").schema.clone();
observation.removeIndex({ farmId: 1, sensor: 1, itemId: 1 });
observation.add({
  plotId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  geometryHash: { type: String, required: true },
});
observation.index({ farmId: 1, plotId: 1, sensor: 1, itemId: 1 }, { unique: true });
const preview = require("./SatellitePreview").schema.clone();
module.exports = {
  Observation: mongoose.model("PlotSatelliteObservation", observation),
  SatellitePreview: mongoose.model("PlotSatellitePreview", preview),
};
