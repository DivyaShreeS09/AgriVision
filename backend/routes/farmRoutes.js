const express = require("express");
const router = express.Router();
const { z } = require("zod");
const { addFarm, getFarms, updateFarmDetails, analyzeFarm } = require("../controllers/farmController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { validate, validId } = require("../middleware/validation");
const { farmSchema } = require("../services/geometry");

router.post("/add", protect, authorize("farmer"), validate(farmSchema), addFarm);
router.get("/", protect, getFarms);
router.patch(
  "/:id",
  protect,
  authorize("farmer"),
  validId,
  validate(
    z
      .object({
        farmName: z.string().trim().min(1).max(120),
        soilType: z.string().trim().max(80),
      })
      .strict(),
  ),
  updateFarmDetails,
);
router.post("/:id/analyze", protect, validId, analyzeFarm);
router.use("/:farmId/lifecycle", require("./farmLifecycleRoutes"));

module.exports = router;
