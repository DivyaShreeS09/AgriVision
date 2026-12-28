const router = require("express").Router();
const User = require("../models/User");
const Farm = require("../models/Farm");
const CropListing = require("../models/CropListing");
const { protect, authorize } = require("../middleware/authMiddleware");
const { sameSide } = require("../services/demo");
const { z, validate, validId } = require("../middleware/validation");

const label = z.string().trim().min(1).max(80);
const schema = z.discriminatedUnion("enabled", [
  z.object({ enabled: z.literal(false) }).strict(),
  z
    .object({
      enabled: z.literal(true),
      businessName: label,
      crop: label,
      district: label,
      minimumKg: z.number().int().min(1).max(1_000_000),
      grade: z.enum(["A", "B", "C"]).optional(),
    })
    .strict(),
]);
const normalized = (value) => value.normalize("NFKC").trim().toLowerCase();
router.use(protect);
router.get("/preferences", authorize("trader"), async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select("+buyerPreference");
    res.json({ success: true, data: user?.buyerPreference || { enabled: false } });
  } catch (err) {
    next(err);
  }
});
router.put("/preferences", authorize("trader"), validate(schema), async (req, res, next) => {
  try {
    if (!req.body.enabled) await User.updateOne({ _id: req.user.id }, { $unset: { buyerPreference: "" } });
    else
      await User.updateOne(
        { _id: req.user.id },
        {
          $set: {
            buyerPreference: {
              ...req.body,
              cropKey: normalized(req.body.crop),
              districtKey: normalized(req.body.district),
            },
          },
        },
      );
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});
router.get("/listings/:id", authorize("farmer"), validId, async (req, res, next) => {
  try {
    const listing = await CropListing.findOne({
      _id: req.params.id,
      farmerId: req.user.id,
      status: "available",
      unit: "kg",
    })
      .select("cropName farmId qualityGrade quantity")
      .lean();
    if (!listing) return res.status(404).json({ success: false, message: "Owned listing not found" });
    const farm = await Farm.findOne({ _id: listing.farmId, farmerId: req.user.id }).select(
      "district districtSource",
    );
    if (!farm?.district || farm.districtSource !== "user_entered")
      return res.json({
        success: true,
        data: [],
        reason: "A user-entered farm district is needed for matching",
      });
    const gradeFilter = [{ "buyerPreference.grade": { $exists: false } }];
    if (["A", "B", "C"].includes(listing.qualityGrade))
      gradeFilter.push({ "buyerPreference.grade": listing.qualityGrade });
    const buyers = await User.find({
      _id: { $ne: req.user.id, ...sameSide(req).farmerId },
      role: "trader",
      "buyerPreference.enabled": true,
      "buyerPreference.cropKey": normalized(listing.cropName),
      "buyerPreference.districtKey": normalized(farm.district),
      "buyerPreference.minimumKg": { $gte: 1, $lte: listing.quantity },
      $or: gradeFilter,
    })
      .select("+buyerPreference")
      .sort({ "buyerPreference.grade": -1, _id: 1 })
      .limit(25)
      .lean();
    res.json({
      success: true,
      data: buyers.map(({ buyerPreference: p }) => ({
        businessName: p.businessName,
        crop: p.crop,
        district: p.district,
        minimumKg: p.minimumKg,
        grade: p.grade ?? null,
        gradeMatch: p.grade ? "preferred_grade" : "any_grade",
      })),
      availableQuantityKg: listing.quantity,
      limitations:
        "Opt-in compatibility uses the farm's reported district, available stock and seller-declared grade. It does not indicate a committed order or market demand.",
    });
  } catch (err) {
    next(err);
  }
});
module.exports = router;
