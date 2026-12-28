const router = require("express").Router(),
  Farm = require("../models/Farm"),
  SoilTest = require("../models/SoilTest");
const { protect, authorize } = require("../middleware/authMiddleware"),
  { z, id, validate } = require("../middleware/validation");
const { requestHash } = require("../services/farmLedger"),
  { indianDate } = require("../services/localDates");
const schemes = require("../data/schemes.json"),
  pests = require("../data/pests.json");
const { normalizeCrop } = require("../services/cropWater"),
  { storageGuide } = require("../services/storageGuide"),
  { yieldHistory } = require("../services/yieldHistory"),
  planning = require("../services/planning");
router.get("/schemes", (_req, res) => res.json({ success: true, data: schemes }));
router.get(
  "/alerts",
  validate(z.object({ farmId: id.optional() }).strict(), "query"),
  // State-wide alerts are public. Naming a field needs its owner.
  (req, res, next) => (req.validated.query.farmId ? protect(req, res, next) : next()),
  async (req, res, next) => {
    try {
      const farm = req.validated.query.farmId
        ? await Farm.findOne({ _id: req.validated.query.farmId, farmerId: req.user.id })
            .select("district")
            .lean()
        : null;
      if (req.validated.query.farmId && !farm) return res.status(404).json({ message: "Field not found" });
      res.json({
        success: true,
        data: {
          district: farm?.district || null,
          ...(await require("../services/officialAlerts").officialAlerts(farm?.district)),
        },
      });
    } catch (e) {
      next(e);
    }
  },
);
router.use(protect);
router.get(
  "/yield-history",
  validate(
    z.object({ crop: z.string().trim().min(1).max(80), district: z.string().trim().min(1).max(80) }).strict(),
    "query",
  ),
  (req, res) =>
    res.json({ success: true, data: yieldHistory(req.validated.query.crop, req.validated.query.district) }),
);
const cropQuery = validate(z.object({ crop: z.string().trim().min(1).max(80) }).strict(), "query");
router.get("/storage", cropQuery, (req, res) =>
  res.json({ success: true, data: storageGuide(req.validated.query.crop) }),
);
router.get("/pests", cropQuery, (req, res) => {
  const crop = normalizeCrop(req.validated.query.crop);
  res.json({
    success: true,
    data: {
      crop,
      source: pests.source,
      verified_on: pests.verified_on,
      pests: pests.crops[crop] || [],
      guide_url: pests.guides[crop] || null,
      index_url: pests.index_url,
    },
  });
});
router.use("/farms/:farmId", authorize("farmer"), async (req, res, next) => {
  if (!id.safeParse(req.params.farmId).success)
    return res.status(400).json({ message: "Invalid field identifier" });
  try {
    req.farm = await Farm.findOne({ _id: req.params.farmId, farmerId: req.user.id }).lean();
    if (!req.farm) return res.status(404).json({ message: "Field not found" });
    next();
  } catch (e) {
    next(e);
  }
});
router.get("/farms/:farmId/soil", async (req, res, next) => {
  try {
    res.json({ success: true, data: await planning.soilEvidence(req.farm) });
  } catch (e) {
    next(e);
  }
});
const measured = (max) => z.number().finite().min(0).max(max).optional();
const values = {
  ph: z.number().min(2).max(12).optional(),
  ecDsM: measured(50),
  organicCarbonPct: measured(30),
  nitrogenKgHa: measured(5000),
  phosphorusKgHa: measured(2000),
  potassiumKgHa: measured(10000),
};
router.post(
  "/farms/:farmId/soil-tests",
  validate(
    z
      .object({
        requestId: z.uuid(),
        plotId: id.optional(),
        sampleDate: z.iso.date().refine((v) => v <= indianDate(), "Sample date cannot be in the future"),
        laboratory: z.string().trim().min(1).max(160),
        reportNumber: z.string().trim().max(80).default(""),
        depthCm: z
          .tuple([z.number().min(0).max(200), z.number().min(1).max(200)])
          .refine(([a, b]) => a < b, "Depth must run from shallow to deep"),
        ...values,
      })
      .strict()
      .refine(
        (v) => Object.keys(values).some((k) => v[k] !== undefined),
        "Enter at least one measured value",
      ),
  ),
  async (req, res, next) => {
    try {
      const digest = requestHash(req.body),
        key = { farmId: req.farm._id, requestId: req.body.requestId };
      const replay = (row) =>
        row.requestHash === digest
          ? res.json({ success: true, data: row, duplicate: true })
          : res.status(409).json({ message: "Request ID already used with different values" });
      const existing = await SoilTest.findOne(key).lean();
      if (existing) return replay(existing);
      if (
        req.body.plotId &&
        !(await require("../models/FarmPlot").exists({ _id: req.body.plotId, farmId: req.farm._id }))
      )
        return res.status(404).json({ message: "Plot not found" });
      await SoilTest.init();
      const used = new Set(
        (await SoilTest.find({ farmId: req.farm._id }).select("slot").lean()).map((t) => t.slot),
      );
      let slot = 1;
      while (used.has(slot)) slot++;
      if (slot > 100) return res.status(409).json({ message: "This field already has 100 soil reports" });
      try {
        res.status(201).json({
          success: true,
          data: await SoilTest.create({ ...req.body, farmId: req.farm._id, slot, requestHash: digest }),
        });
      } catch (e) {
        if (e.code !== 11000) throw e;
        const row = await SoilTest.findOne(key).lean();
        if (row) return replay(row);
        res.status(409).json({ message: "Another report was saved at the same time. Try again." });
      }
    } catch (e) {
      next(e);
    }
  },
);
router.post(
  "/farms/:farmId/soil-tests/:testId/void",
  validate(z.object({ reason: z.string().trim().min(1).max(200) }).strict()),
  async (req, res, next) => {
    try {
      if (!id.safeParse(req.params.testId).success)
        return res.status(400).json({ message: "Invalid report identifier" });
      const data = await SoilTest.findOneAndUpdate(
        { _id: req.params.testId, farmId: req.farm._id, voidedAt: { $exists: false } },
        { $set: { voidedAt: new Date(), voidReason: req.body.reason } },
        { returnDocument: "after", lean: true },
      );
      if (!data) return res.status(404).json({ message: "Active soil report not found" });
      res.json({ success: true, data });
    } catch (e) {
      next(e);
    }
  },
);
router.post(
  "/farms/:farmId/suitability",
  validate(
    z
      .object({
        sowingMonth: z.number().int().min(1).max(12),
        irrigated: z.boolean(),
        waterMm: z.number().positive().max(5000).optional(),
      })
      .strict()
      .refine((v) => v.irrigated || !v.waterMm, "Water can be entered only with irrigation"),
  ),
  async (req, res, next) => {
    try {
      res.json({ success: true, data: await planning.suitability(req.farm, req.body) });
    } catch (e) {
      next(e);
    }
  },
);
router.get("/farms/:farmId/resources", async (req, res, next) => {
  try {
    const seasons = await require("../models/FarmSeason")
      .find({ farmId: req.farm._id })
      .select("-events.photo")
      .sort({ startDate: -1, _id: -1 })
      .limit(20)
      .lean();
    res.json({
      success: true,
      data: {
        basis: "farmer_entered_records",
        seasons: seasons.map(require("../services/resourceIndicators").resourceIndicators),
        limitations: [
          "Ratios appear only when every irrigation record has a volume or depth.",
          "Seasons differ in weather, variety and soil, so a change does not prove a cause.",
          "No carbon, emission or environmental benefit is calculated.",
        ],
      },
    });
  } catch (e) {
    next(e);
  }
});
module.exports = router;
