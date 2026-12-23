const router = require("express").Router();
const c = require("../controllers/marketplaceController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { z, id, text, positive, date, page, validate, validId } = require("../middleware/validation");
router.use(protect);
router.post(
  "/create",
  authorize("farmer"),
  validate(
    z
      .object({
        farmId: id,
        cropName: text,
        quantity: positive.int(),
        qualityGrade: z.enum(["A", "B", "C"]).default("A"),
        pricePerUnit: positive,
        harvestDate: date
          .refine((value) => Date.parse(value) <= Date.now(), "Harvest date cannot be in the future")
          .optional(),
      })
      .strict(),
  ),
  c.createListing,
);
router.get("/all", validate(page, "query"), c.getAllListings);
router.post(
  "/buy",
  authorize("trader"),
  validate(z.object({ listingId: id, quantityToBuy: positive.int(), requestId: z.uuid() }).strict()),
  c.buyCrop,
);
router.get("/orders", c.getOrders);
router.post("/:id/delist", authorize("farmer"), validId, c.delist);
router.patch(
  "/orders/:id",
  validId,
  validate(z.object({ status: z.enum(["dispatched", "received"]) }).strict()),
  c.advanceOrder,
);
router.post("/orders/:id/cancel", validId, c.cancelOrder);

router.get(
  "/activity",
  authorize("farmer"),
  require("../controllers/marketplaceIntelligenceController").getActivity,
);

router.get("/orders/:id/trace", validId, require("../controllers/supplyChainController").getTrace);

router.post(
  "/orders/:id/inspection",
  authorize("farmer", "trader"),
  validId,
  validate(
    z
      .object({
        condition: z.enum(["satisfactory", "damaged", "mixed", "not_assessed"]),
        notes: z.string().trim().max(500).default(""),
      })
      .strict(),
  ),
  require("../controllers/supplyChainController").recordInspection,
);

module.exports = router;
