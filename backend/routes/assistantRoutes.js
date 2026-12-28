const router = require("express").Router(),
  { rateLimit } = require("express-rate-limit");
const { protect, accountKey } = require("../middleware/authMiddleware"),
  { z, id, validate } = require("../middleware/validation");
router.use(
  protect,
  rateLimit({
    windowMs: 60000,
    limit: 10,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    keyGenerator: accountKey,
    message: { success: false, message: "Too many questions. Wait a minute and try again." },
  }),
);
router.post(
  "/ask",
  validate(
    z
      .object({
        question: z.string().trim().min(2).max(500),
        previous: z.string().trim().max(500).optional(),
        language: z.enum(["en", "ta"]),
        farmId: id.optional(),
        seasonId: id.optional(),
      })
      .strict()
      .refine((v) => !v.seasonId || v.farmId, "Choose a field with the season"),
  ),
  async (req, res, next) => {
    try {
      const { farmId, seasonId, ...input } = req.body;
      const farm = farmId
        ? await require("../models/Farm").findOne({ _id: farmId, farmerId: req.user.id }).lean()
        : null;
      if (farmId && !farm) return res.status(404).json({ success: false, message: "Field not found" });
      const season = seasonId
        ? await require("../models/FarmSeason")
            .findOne({ _id: seasonId, farmId: farm._id })
            .select("-events.photo")
            .lean()
        : null;
      if (seasonId && !season) return res.status(404).json({ success: false, message: "Season not found" });
      const account = await require("../models/User").findById(req.user.id).select("name").lean();
      res.set("Cache-Control", "private, no-store").json({
        success: true,
        data: await require("../services/assistant").answer({
          ...input,
          farm,
          season,
          userId: req.user.id,
          names: [account?.name, farm?.farmName],
        }),
      });
    } catch (e) {
      next(e);
    }
  },
);
module.exports = router;
