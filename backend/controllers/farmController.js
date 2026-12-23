const Farm = require("../models/Farm");
const { geometry } = require("../services/geometry");
exports.addFarm = async (req, res, next) => {
  let spatial;
  try {
    spatial = geometry(req.body.boundaries, req.body.location);
  } catch (error) {
    return res.status(400).json({ success: false, code: "INVALID_GEOMETRY", message: error.message });
  }
  try {
    const { farmName, cropType, soilType, district, location } = req.body;
    const candidate = {
      farmerId: req.user.id,
      farmName,
      cropType,
      soilType,
      district,
      districtSource: district ? "user_entered" : undefined,
      location: { type: "Point", coordinates: [location.lng, location.lat] },
      ...spatial,
    };
    const verification = require("../services/districtBoundaries").identify(candidate);
    if (verification.status === "conflict")
      return res
        .status(422)
        .json({
          success: false,
          message: verification.reason || "Entered district conflicts with verified boundary",
          data: verification,
        });
    if (verification.status === "verified") {
      candidate.district = verification.district;
      candidate.districtSource = district ? "user_entered" : "official_boundary";
    }
    candidate.districtVerification = verification;
    const farm = await Farm.create(candidate);
    return res.status(201).json({ success: true, data: farm });
  } catch (error) {
    next(error);
  }
};
exports.getFarms = async (req, res, next) => {
  try {
    res.json({
      success: true,
      data: await Farm.find({ farmerId: req.user.id }).sort({ _id: -1 }).limit(100),
    });
  } catch (error) {
    next(error);
  }
};
exports.updateFarmDetails = async (req, res, next) => {
  try {
    const { farmName, soilType } = req.body;
    const farm = await Farm.findOneAndUpdate(
      { _id: req.params.id, farmerId: req.user.id },
      { $set: { farmName, soilType } },
      { returnDocument: "after", runValidators: true },
    );
    if (!farm) return res.status(404).json({ success: false, message: "Farm not found" });
    return res.json({ success: true, data: farm });
  } catch (error) {
    next(error);
  }
};
exports.analyzeFarm = async (req, res, next) => {
  try {
    const farm = await Farm.findOne({ _id: req.params.id, farmerId: req.user.id });
    if (!farm) return res.status(404).json({ success: false, message: "Farm not found" });
    const observations = await require("../models/Observation")
      .find({ farmId: farm.id })
      .sort({ acquiredAt: -1 })
      .limit(100);
    if (observations.length)
      return res.json({
        success: true,
        data: {
          ...observations[0].result,
          observations,
          average_ndvi: observations[0].result.indices.NDVI.mean,
          satellite_timestamp: observations[0].acquiredAt,
        },
      });
    return res.json({
      success: true,
      data: {
        status: "unavailable",
        farm_id: farm.id,
        observations: [],
        reason:
          "No processed satellite observations are stored for this farm. Search imagery and process a real acquisition first.",
        source: null,
        average_ndvi: null,
        satellite_timestamp: null,
      },
    });
  } catch (error) {
    next(error);
  }
};
