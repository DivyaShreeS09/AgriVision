const router = require("express").Router();
const User = require("../models/User");
const Farm = require("../models/Farm");
const { protect } = require("../middleware/authMiddleware");
router.get("/stats", protect, async (req, res, next) => {
  try {
    const [totalFarmers, totalTraders, totalFarms] = await Promise.all([
      User.countDocuments({ role: "farmer" }),
      User.countDocuments({ role: "trader" }),
      Farm.countDocuments(),
    ]);
    res.json({
      success: true,
      data: { totalFarmers, totalTraders, totalFarms, marketVolume: null, marketVolumeStatus: "unavailable" },
    });
  } catch (error) {
    next(error);
  }
});
router.get("/momentum", protect, (req, res) =>
  res.json({
    success: true,
    status: "unavailable",
    data: [],
    reason: "Verified comparable commodity price history has not been acquired.",
  }),
);
module.exports = router;
