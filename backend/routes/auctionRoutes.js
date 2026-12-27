const router = require("express").Router();
const c = require("../controllers/auctionController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { z, id, text, positive, date, page, validate, validId } = require("../middleware/validation");
router.use(protect);
const create = z
  .object({
    farmId: id,
    cropName: text,
    quantity: positive,
    startingBid: positive,
    startTime: date,
    endTime: date,
  })
  .strict()
  .refine((v) => new Date(v.endTime) > new Date(v.startTime), "End time must follow start time");
router.post("/create", authorize("farmer"), validate(create), c.createAuction);
router.get("/all", validate(page, "query"), c.getAllAuctions);
router.post(
  "/:id/bid",
  authorize("trader"),
  validId,
  validate(z.object({ bidAmount: positive }).strict()),
  c.placeBid,
);
router.post("/:id/cancel", authorize("farmer"), validId, validate(z.object({}).strict()), c.cancelAuction);
router.post("/:id/archive", authorize("farmer"), validId, validate(z.object({}).strict()), c.archiveAuction);
module.exports = router;
