const router = require("express").Router({ mergeParams: true });
const { z } = require("zod");
const { protect, authorize } = require("../middleware/authMiddleware");
const { validate } = require("../middleware/validation");
const Farm = require("../models/Farm"),
  Plot = require("../models/FarmPlot"),
  Season = require("../models/FarmSeason");
const { geometry, farmSchema } = require("../services/geometry");
const { contained, summary, csv, requestHash } = require("../services/farmLedger");
const { indianDate } = require("../services/localDates");
const id = z.string().regex(/^[a-f\d]{24}$/i),
  label = z.string().trim().min(1).max(120),
  date = z.iso.date();
const requestId = z.uuid();
router.use(protect, authorize("farmer"), async (req, res, next) => {
  if (!id.safeParse(req.params.farmId).success)
    return res.status(400).json({ message: "Invalid farm identifier" });
  try {
    req.farm = await Farm.findOne({ _id: req.params.farmId, farmerId: req.user.id }).lean();
    if (!req.farm) return res.status(404).json({ message: "Farm not found" });
    next();
  } catch (e) {
    next(e);
  }
});
const duplicate = (res, current, body) =>
  current.requestHash === requestHash(body)
    ? res.json({ success: true, data: current, duplicate: true })
    : res.status(409).json({ message: "Request ID was already used for different values" });
const signalDiary = async (data) => {
  try {
    await require("../services/farmEvidenceEvents").recordEvent(
      data.farmId,
      "diary",
      [String(data._id), data.revision],
      new Date(),
    );
  } catch {
    /* A saved farmer record survives a temporarily unavailable optional plan worker. */
  }
};
router.get(
  "/stage-comparison",
  validate(z.object({ crop: z.string().trim().min(1).max(120).optional() }).strict(), "query"),
  async (req, res, next) => {
    try {
      const seasons = await Season.find({ farmId: req.farm._id })
        .select("name plotId startDate endDate crops")
        .sort({ startDate: -1 })
        .limit(20)
        .lean();
      const fields =
        "plotId sensor resolutionM acquiredAt validCoverage result.indices result.collection result.processing_method";
      const [farmRows, plotRows] = await Promise.all([
        require("../models/Observation")
          .find({ farmId: req.farm._id })
          .select(fields)
          .sort({ acquiredAt: -1 })
          .limit(1001)
          .lean(),
        require("../models/PlotSatellite")
          .Observation.find({ farmId: req.farm._id })
          .select(fields)
          .sort({ acquiredAt: -1 })
          .limit(1001)
          .lean(),
      ]);
      const result = require("../services/stageComparison").alignStages(
        seasons,
        [...farmRows.slice(0, 1000), ...plotRows.slice(0, 1000)],
        req.query.crop,
      );
      res.json({
        success: true,
        data: { ...result, truncated: farmRows.length > 1000 || plotRows.length > 1000 },
      });
    } catch (e) {
      next(e);
    }
  },
);
router.get("/geography", async (req, res, next) => {
  try {
    const occupied = await Promise.all([
      Plot.exists({ farmId: req.farm._id }),
      Season.exists({ farmId: req.farm._id }),
      require("../models/Observation").exists({ farmId: req.farm._id }),
      require("../models/SatelliteCollection").exists({ farmId: req.farm._id }),
    ]);
    res.json({
      success: true,
      data: {
        verification: require("../services/districtBoundaries").identify(req.farm),
        revision: req.farm.boundaryRevision || 0,
        boundaries: req.farm.boundaries.coordinates[0],
        location: req.farm.location.coordinates,
        district: req.farm.district || "",
        editable: !req.farm.spatialUsedAt && !occupied.some(Boolean),
        history_count: req.farm.boundaryHistory?.length || 0,
      },
    });
  } catch (e) {
    next(e);
  }
});
router.patch(
  "/boundary",
  validate(
    z
      .object({
        revision: z.number().int().nonnegative(),
        location: farmSchema.shape.location,
        boundaries: farmSchema.shape.boundaries,
        district: z.string().trim().min(1).max(80).optional(),
      })
      .strict(),
  ),
  async (req, res, next) => {
    try {
      const { revision, location, district } = req.body;
      let spatial;
      try {
        spatial = geometry(req.body.boundaries, location);
      } catch (e) {
        return res.status(400).json({ message: e.message });
      }
      const occupied = await Promise.all([
        Plot.exists({ farmId: req.farm._id }),
        Season.exists({ farmId: req.farm._id }),
        require("../models/Observation").exists({ farmId: req.farm._id }),
        require("../models/SatelliteCollection").exists({ farmId: req.farm._id }),
      ]);
      if (occupied.some(Boolean) || req.farm.spatialUsedAt)
        return res
          .status(409)
          .json({
            message:
              "This farm has spatial or seasonal evidence. Its original boundary is preserved; register a corrected field separately rather than relabel historical measurements.",
          });
      const candidate = {
        ...req.farm,
        ...spatial,
        district: district || req.farm.district,
        location: { type: "Point", coordinates: [location.lng, location.lat] },
      };
      const verified = require("../services/districtBoundaries").identify(candidate);
      if (verified.status === "conflict")
        return res.status(422).json({ message: "District and geometry conflict", data: verified });
      if (verified.status === "verified") candidate.district = verified.district;
      const data = await Farm.findOneAndUpdate(
        {
          _id: req.farm._id,
          farmerId: req.user.id,
          spatialUsedAt: { $exists: false },
          "boundaryHistory.19": { $exists: false },
          ...(revision === 0
            ? { $or: [{ boundaryRevision: 0 }, { boundaryRevision: { $exists: false } }] }
            : { boundaryRevision: revision }),
        },
        {
          $set: {
            ...spatial,
            location: candidate.location,
            district: candidate.district,
            districtVerification: verified,
          },
          $inc: { boundaryRevision: 1 },
          $push: {
            boundaryHistory: {
              revision,
              boundaries: req.farm.boundaries,
              location: req.farm.location,
              district: req.farm.district,
              changedAt: new Date(),
            },
          },
        },
        { returnDocument: "after", runValidators: true },
      );
      if (!data)
        return res
          .status(409)
          .json({ message: "Boundary changed, has been used, or edit history limit reached; refresh" });
      res.json({ success: true, data });
    } catch (e) {
      next(e);
    }
  },
);
router.get(
  "/",
  validate(
    z
      .object({
        before: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}~[a-f\d]{24}$/i)
          .optional(),
      })
      .strict(),
    "query",
  ),
  async (req, res, next) => {
    try {
      const before = req.validated.query.before?.split("~");
      const filter = {
        farmId: req.farm._id,
        ...(before
          ? { $or: [{ startDate: { $lt: before[0] } }, { startDate: before[0], _id: { $lt: before[1] } }] }
          : {}),
      };
      const [plots, seasons, legacyPlantingProfile] = await Promise.all([
        Plot.find({ farmId: req.farm._id }).sort({ _id: 1 }).limit(200).lean(),
        Season.find(filter).select("-events.photo").sort({ startDate: -1, _id: -1 }).limit(21).lean(),
        require("../models/CropProfile").findOne({ farmId: req.farm._id }).lean(),
      ]);
      const page = seasons.slice(0, 20),
        last = page.at(-1);
      res.json({
        success: true,
        data: {
          plots,
          seasons: page.map((s) => ({ ...s, events: undefined, summary: summary(s) })),
          legacyPlantingProfile,
          nextCursor: seasons.length > 20 ? last.startDate + "~" + last._id : null,
          limits: { plots: 200, seasonsPerPage: 20, eventsPerSeason: 2000 },
          limitations: [
            "Plot boundaries are owner-entered subdivisions, not verified administrative boundaries. Overlapping plots must not be summed as distinct land.",
          ],
        },
      });
    } catch (e) {
      next(e);
    }
  },
);
router.post(
  "/plots",
  validate(
    z
      .object({
        requestId,
        name: label,
        location: farmSchema.shape.location,
        boundaries: farmSchema.shape.boundaries,
      })
      .strict(),
  ),
  async (req, res, next) => {
    try {
      const locked = await Farm.findOneAndUpdate(
        { _id: req.farm._id, farmerId: req.user.id },
        { $set: { spatialUsedAt: new Date() } },
        { returnDocument: "after" },
      ).lean();
      req.farm = locked;
      const existing = await Plot.findOne({ farmId: req.farm._id, requestId: req.body.requestId }).lean();
      if (existing) return duplicate(res, existing, req.body);
      let spatial;
      try {
        spatial = geometry(req.body.boundaries, req.body.location);
      } catch (e) {
        return res.status(400).json({ message: e.message });
      }
      if (!contained(req.farm.boundaries.coordinates[0], spatial.boundaries.coordinates[0]))
        return res.status(400).json({ message: "Plot must be entirely within the farm boundary" });
      for (let attempt = 0; attempt < 3; attempt++) {
        const used = new Set(
          (await Plot.find({ farmId: req.farm._id }).select("slot").lean()).map((p) => p.slot),
        );
        let slot = 1;
        while (used.has(slot) && slot <= 200) slot++;
        if (slot > 200) return res.status(409).json({ message: "Plot limit reached" });
        try {
          const data = await Plot.create({
            farmId: req.farm._id,
            slot,
            requestHash: requestHash(req.body),
            requestId: req.body.requestId,
            name: req.body.name,
            ...spatial,
            location: { type: "Point", coordinates: [req.body.location.lng, req.body.location.lat] },
          });
          return res.status(201).json({ success: true, data });
        } catch (e) {
          if (e.code !== 11000) throw e;
          const replay = await Plot.findOne({ farmId: req.farm._id, requestId: req.body.requestId }).lean();
          if (replay) return duplicate(res, replay, req.body);
        }
      }
      res.status(409).json({ message: "Plot allocation changed; retry the same request" });
    } catch (e) {
      next(e);
    }
  },
);
router.post(
  "/seasons",
  validate(
    z
      .object({
        requestId,
        name: label,
        plotId: id.optional(),
        previousSeasonId: id.optional(),
        startDate: date,
        mode: z.enum(["single_crop", "intercrop"]),
        crops: z
          .array(z.object({ crop: label, variety: z.string().trim().max(120).default("") }).strict())
          .min(1)
          .max(8),
      })
      .strict()
      .refine((v) => v.mode === "intercrop" || v.crops.length === 1, "Single-crop seasons require one crop"),
  ),
  async (req, res, next) => {
    try {
      req.farm = await Farm.findOneAndUpdate(
        { _id: req.farm._id, farmerId: req.user.id },
        { $set: { spatialUsedAt: new Date() } },
        { returnDocument: "after" },
      ).lean();
      const existing = await Season.findOne({ farmId: req.farm._id, requestId: req.body.requestId }).lean();
      if (existing) return duplicate(res, existing, req.body);
      const plot = req.body.plotId
        ? await Plot.findOne({ _id: req.body.plotId, farmId: req.farm._id }).lean()
        : null;
      if (req.body.plotId && !plot) return res.status(404).json({ message: "Plot not found" });
      if (req.body.previousSeasonId) {
        const previous = await Season.findOne({
          _id: req.body.previousSeasonId,
          farmId: req.farm._id,
          plotId: plot ? plot._id : null,
        }).lean();
        if (
          !previous ||
          previous.startDate >= req.body.startDate ||
          (previous.endDate && previous.endDate >= req.body.startDate)
        )
          return res
            .status(400)
            .json({ message: "Rotation reference must be an earlier season on the same plot" });
      }
      let areaHa = plot?.area;
      if (!areaHa) {
        try {
          areaHa = geometry(req.farm.boundaries.coordinates[0], {
            lng: req.farm.location.coordinates[0],
            lat: req.farm.location.coordinates[1],
          }).area;
        } catch {
          return res
            .status(422)
            .json({ message: "Existing farm geometry needs review before area-based accounting" });
        }
      }
      const data = await Season.create({
        ...req.body,
        requestHash: requestHash(req.body),
        farmId: req.farm._id,
        areaHa,
        areaSource: "boundary_geodesic_estimate_snapshot",
      });
      res.status(201).json({ success: true, data });
    } catch (e) {
      if (e.code === 11000) {
        const replay = await Season.findOne({ farmId: req.farm._id, requestId: req.body.requestId }).lean();
        if (replay) return duplicate(res, replay, req.body);
      }
      next(e);
    }
  },
);
router.use("/seasons/:seasonId", async (req, res, next) => {
  if (!id.safeParse(req.params.seasonId).success)
    return res.status(400).json({ message: "Invalid season identifier" });
  next();
});
const load = (req) =>
  Season.findOne({ _id: req.params.seasonId, farmId: req.farm._id }).select("-events.photo").lean();
router.get("/seasons/:seasonId/intelligence", async (req, res, next) => {
  try {
    const season = await load(req);
    if (!season) return res.status(404).json({ message: "Season not found" });
    res.json({
      success: true,
      data: await require("../services/seasonIntelligence").assessSeason(req.farm, season),
    });
  } catch (e) {
    next(e);
  }
});
router.put(
  "/seasons/:seasonId/crop-context",
  validate(
    z
      .object({
        revision: z.number().int().nonnegative(),
        cropIndex: z.number().int().min(0).max(7),
        plantingDate: date,
        stageDurations: z.array(z.number().int().min(1).max(365)).length(4),
        floodedRiceReference: z.boolean().default(false),
      })
      .strict(),
  ),
  async (req, res, next) => {
    try {
      const season = await load(req),
        body = req.body;
      if (!season) return res.status(404).json({ message: "Season not found" });
      if (
        !season.crops[body.cropIndex] ||
        body.plantingDate < season.startDate ||
        body.plantingDate > indianDate() ||
        (season.endDate && body.plantingDate > season.endDate)
      )
        return res
          .status(422)
          .json({ message: "Crop planting date must belong to this season and not be future" });
      if (
        body.floodedRiceReference &&
        require("../services/cropWater").normalizeCrop(season.crops[body.cropIndex].crop) !== "rice"
      )
        return res.status(422).json({ message: "Flooded-rice reference applies only to rice" });
      const prefix = "crops." + body.cropIndex + ".";
      const updated = await Season.findOneAndUpdate(
        { _id: season._id, farmId: req.farm._id, status: "open", revision: body.revision },
        {
          $set: {
            [prefix + "plantingDate"]: body.plantingDate,
            [prefix + "stageDurations"]: body.stageDurations,
            [prefix + "floodedRiceReference"]: body.floodedRiceReference,
          },
          $inc: { revision: 1 },
        },
        { returnDocument: "after" },
      ).select("-events.photo");
      if (!updated)
        return res.status(409).json({ message: "Season changed or is closed; refresh before editing" });
      res.json({ success: true, data: updated });
    } catch (e) {
      next(e);
    }
  },
);
router.use(
  "/plots/:plotId/satellite",
  require("express-rate-limit").rateLimit({
    windowMs: 60000,
    limit: 6,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  }),
);
const satelliteSelection = z
  .object({
    sensor: z.enum(["sentinel-2", "landsat"]),
    start_date: date,
    end_date: date,
    max_cloud: z.number().min(0).max(100).default(30),
    item_id: z
      .string()
      .regex(/^[A-Za-z0-9_.-]{1,180}$/)
      .optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.start_date <= v.end_date &&
      Date.parse(v.end_date) - Date.parse(v.start_date) <= 180 * 86400000 &&
      v.end_date <= indianDate(),
    "Use a past date range of at most180days",
  );
router.post("/plots/:plotId/satellite/:operation", validate(satelliteSelection), async (req, res, next) => {
  try {
    if (!id.safeParse(req.params.plotId).success || !["search", "process"].includes(req.params.operation))
      return res.status(400).json({ message: "Invalid plot operation" });
    const plot = await Plot.findOne({ _id: req.params.plotId, farmId: req.farm._id }).lean();
    if (!plot) return res.status(404).json({ message: "Plot not found" });
    const models = require("../models/PlotSatellite");
    const hash = requestHash(plot.boundaries);
    if (req.params.operation === "search")
      return res.json({
        success: true,
        data: await require("../services/intelligenceService").intelligence("/satellite/search", {
          ...req.body,
          geometry: plot.boundaries,
        }),
      });
    if (!req.body.item_id)
      return res.status(400).json({ message: "Choose a genuine catalog item before processing" });
    if (
      (await models.Observation.countDocuments({ farmId: req.farm._id, plotId: plot._id })) >= 120 &&
      !(await models.Observation.exists({
        farmId: req.farm._id,
        plotId: plot._id,
        sensor: req.body.sensor,
        itemId: req.body.item_id,
      }))
    )
      return res.status(409).json({ message: "Plot observation storage limit reached" });
    const token = require("node:crypto").randomUUID(),
      now = new Date();
    const leased = await Plot.updateOne(
      {
        _id: plot._id,
        farmId: req.farm._id,
        $or: [{ processingLeaseUntil: { $exists: false } }, { processingLeaseUntil: { $lte: now } }],
      },
      { $set: { processingToken: token, processingLeaseUntil: new Date(+now + 180000) } },
    );
    if (!leased.modifiedCount)
      return res
        .status(409)
        .json({ message: "This plot is already processing imagery; retry after completion" });
    try {
      // Recheck under the lease; concurrent requests cannot exceed storage ceiling.
      if (
        (await models.Observation.countDocuments({ farmId: req.farm._id, plotId: plot._id })) >= 120 &&
        !(await models.Observation.exists({
          farmId: req.farm._id,
          plotId: plot._id,
          sensor: req.body.sensor,
          itemId: req.body.item_id,
        }))
      )
        return res.status(409).json({ message: "Plot observation storage limit reached" });
      const data = await require("../services/satelliteObservations").processSatellite(
        { ...req.farm, id: String(req.farm._id), boundaries: plot.boundaries },
        req.body,
        { requirePreview: true, models, scope: { plotId: plot._id, geometryHash: hash } },
      );
      res.json({ success: true, data });
    } finally {
      await Plot.updateOne(
        { _id: plot._id, processingToken: token },
        { $unset: { processingToken: 1, processingLeaseUntil: 1 } },
      );
    }
  } catch (e) {
    next(e);
  }
});
router.get("/plots/:plotId/satellite/:observationId/:layer", async (req, res, next) => {
  try {
    if (
      !id.safeParse(req.params.plotId).success ||
      !id.safeParse(req.params.observationId).success ||
      !require("../services/satelliteObservations").allowedLayers.includes(req.params.layer)
    )
      return res.status(400).json({ message: "Invalid artifact" });
    const models = require("../models/PlotSatellite"),
      plot = await Plot.findOne({ _id: req.params.plotId, farmId: req.farm._id }).lean();
    if (!plot) return res.status(404).json({ message: "Plot not found" });
    const observation = await models.Observation.findOne({
      _id: req.params.observationId,
      farmId: req.farm._id,
      plotId: plot._id,
      geometryHash: requestHash(plot.boundaries),
    }).lean();
    const preview =
      observation &&
      (await models.SatellitePreview.findOne({ _id: observation._id, farmId: req.farm._id })
        .select("+layers")
        .lean());
    if (!observation || !require("../services/satelliteObservations").matchingPreview(observation, preview))
      return res.status(404).json({ message: "Artifact not found" });
    const binary = preview.layers[req.params.layer];
    if (!binary) return res.status(404).json({ message: "Spatial layer unavailable for this acquisition" });
    const bytes = Buffer.isBuffer(binary) ? binary : Buffer.from(binary.value());
    res
      .set({
        "Content-Type": "image/png",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      })
      .send(req.params.layer === "NDVI_ZONES" ? require("../services/zoneColours").zoneColours(bytes) : bytes);
  } catch (e) {
    next(e);
  }
});
router.get("/seasons/:seasonId", async (req, res, next) => {
  try {
    const data = await load(req);
    if (!data) return res.status(404).json({ message: "Season not found" });
    data.events.sort((a, b) => a.date.localeCompare(b.date) || +a.recordedAt - +b.recordedAt);
    res.json({ success: true, data: { ...data, summary: summary(data) } });
  } catch (e) {
    next(e);
  }
});
const entry = z
  .object({
    requestId,
    kind: z.enum([
      "planting",
      "transplanting",
      "growth_stage",
      "irrigation",
      "activity",
      "labour",
      "machinery",
      "input",
      "observation",
      "harvest",
      "storage",
      "loss",
      "transport",
      "scouting",
      "sale",
      "receipt",
      "expense",
    ]),
    date: date.refine((v) => v <= indianDate(), "Actual records cannot be future-dated"),
    note: z.string().trim().max(500).default(""),
    category: z.string().trim().max(80).optional(),
    costClass: z.enum(["variable", "fixed"]).optional(),
    amountPaise: z.number().int().min(0).max(10_000_000_000).optional(),
    quantity: z
      .number()
      .nonnegative()
      .max(1_000_000_000)
      .refine((v) => Number(v.toFixed(3)) === v, "Use at most three decimal places")
      .optional(),
    unit: z.enum(["kg", "litre", "m3", "mm", "hour", "person_day", "count"]).optional(),
    quality: z.string().trim().max(120).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const money = ["sale", "receipt", "expense"].includes(v.kind),
      weight = ["sale", "harvest", "storage", "loss"].includes(v.kind);
    if ((money && v.amountPaise === undefined) || (!money && v.amountPaise !== undefined))
      ctx.addIssue({
        code: "custom",
        message: "Only expense, sale and other-receipt records carry an amount",
      });
    if ((v.kind === "expense" && !v.costClass) || (v.kind !== "expense" && v.costClass))
      ctx.addIssue({ code: "custom", message: "Expenses require an explicit fixed or variable cost class" });
    if (weight && (v.quantity === undefined || v.unit !== "kg" || (v.kind === "sale" && v.quantity <= 0)))
      ctx.addIssue({
        code: "custom",
        message: "Harvest, storage, loss and sales require kilograms; a sale quantity must be positive",
      });
    if (["m3", "mm"].includes(v.unit) && v.kind !== "irrigation")
      ctx.addIssue({ code: "custom", message: "Cubic metres and millimetres apply to irrigation only" });
    if ((v.quantity === undefined) !== (v.unit === undefined))
      ctx.addIssue({ code: "custom", message: "Quantity and unit must be recorded together" });
  });
router.post("/seasons/:seasonId/events", validate(entry), async (req, res, next) => {
  try {
    const current = await load(req);
    if (!current) return res.status(404).json({ message: "Season not found" });
    const previous = current.events.find((e) => e.requestId === req.body.requestId);
    if (previous) return duplicate(res, previous, req.body);
    if (req.body.date < current.startDate)
      return res.status(400).json({ message: "Record date precedes the season" });
    const data = await Season.findOneAndUpdate(
      {
        _id: current._id,
        farmId: req.farm._id,
        status: "open",
        "events.requestId": { $ne: req.body.requestId },
        "events.1999": { $exists: false },
      },
      {
        $push: { events: { ...req.body, requestHash: requestHash(req.body), recordedAt: new Date() } },
        $inc: { revision: 1 },
      },
      { returnDocument: "after", runValidators: true, lean: true },
    );
    if (!data) {
      const latest = await load(req);
      const previous = latest.events.find((e) => e.requestId === req.body.requestId);
      if (previous) return duplicate(res, previous, req.body);
      return res.status(409).json({ message: "Season closed, changed or reached its record limit" });
    }
    await signalDiary(data);
    res.status(201).json({ success: true, data: { ...data, summary: summary(data) } });
  } catch (e) {
    next(e);
  }
});
router.post(
  "/seasons/:seasonId/events/:eventId/void",
  validate(z.object({ reason: label }).strict()),
  async (req, res, next) => {
    try {
      if (!id.safeParse(req.params.eventId).success)
        return res.status(400).json({ message: "Invalid record identifier" });
      const data = await Season.findOneAndUpdate(
        {
          _id: req.params.seasonId,
          farmId: req.farm._id,
          status: "open",
          events: { $elemMatch: { _id: req.params.eventId, voidedAt: { $exists: false } } },
        },
        {
          $set: { "events.$.voidedAt": new Date(), "events.$.voidReason": req.body.reason },
          $inc: { revision: 1 },
        },
        { returnDocument: "after", lean: true },
      );
      if (!data) return res.status(409).json({ message: "Record not available for correction" });
      await signalDiary(data);
      res.json({ success: true, data: { ...data, summary: summary(data) } });
    } catch (e) {
      next(e);
    }
  },
);
router.post(
  "/seasons/:seasonId/events/:eventId/photo",
  require("express").raw({ type: ["image/png", "image/jpeg"], limit: "1mb" }),
  async (req, res, next) => {
    try {
      if (!id.safeParse(req.params.eventId).success || !Buffer.isBuffer(req.body) || !req.body.length)
        return res.status(400).json({ message: "A PNG or JPEG image body is required" });
      const current = await load(req);
      const event = current?.events.find((e) => String(e._id) === req.params.eventId);
      if (!event) return res.status(404).json({ message: "Owned diary record not found" });
      const digest = require("node:crypto").createHash("sha256").update(req.body).digest("hex");
      if (event.photoSha256 === digest) return res.json({ success: true, duplicate: true });
      if (current.status !== "open" || event.photoSha256)
        return res
          .status(409)
          .json({ message: "Closed records and existing photo evidence cannot be overwritten" });
      let verified;
      try {
        verified = await require("../services/intelligenceService").intelligence("/field-photo/inspect", {
          image_base64: req.body.toString("base64"),
          media_type: req.get("Content-Type").split(";")[0],
        });
      } catch {
        return res.status(503).json({ message: "Photo validation service unavailable; image was not saved" });
      }
      if (verified.status !== "available" || verified.sha256 !== digest)
        return res
          .status([400, 413, 422].includes(verified.upstream_status) ? 422 : 503)
          .json({ message: verified.reason || "Photo could not be validated" });
      const data = await Season.findOneAndUpdate(
        {
          _id: current._id,
          farmId: req.farm._id,
          status: "open",
          events: { $elemMatch: { _id: req.params.eventId, photoSha256: { $exists: false } } },
          $expr: { $lte: [{ $add: [{ $ifNull: ["$photoBytes", 0] }, req.body.length] }, 4 * 1024 * 1024] },
        },
        {
          $set: {
            "events.$.photo": req.body,
            "events.$.photoSha256": digest,
            "events.$.photoMime": verified.media_type,
            "events.$.photoWidth": verified.width,
            "events.$.photoHeight": verified.height,
            "events.$.photoRecordedAt": new Date(),
          },
          $inc: { photoBytes: req.body.length, revision: 1 },
        },
        { returnDocument: "after", lean: true, projection: { "events.photo": 0 } },
      );
      if (!data) {
        const latest = await load(req);
        if (latest?.events.some((e) => String(e._id) === req.params.eventId && e.photoSha256 === digest))
          return res.json({ success: true, duplicate: true });
        return res
          .status(409)
          .json({ message: "Record changed or the 4 MiB season photo limit was reached" });
      }
      res
        .status(201)
        .json({
          success: true,
          data: {
            sha256: digest,
            width: verified.width,
            height: verified.height,
            basis: "farmer_uploaded_photo",
          },
        });
    } catch (e) {
      next(e);
    }
  },
);
router.get("/seasons/:seasonId/events/:eventId/photo", async (req, res, next) => {
  try {
    if (!id.safeParse(req.params.eventId).success)
      return res.status(400).json({ message: "Invalid record identifier" });
    const season = await Season.findOne({ _id: req.params.seasonId, farmId: req.farm._id })
      .select("+events.photo")
      .lean();
    const event = season?.events.find((e) => String(e._id) === req.params.eventId);
    if (!event?.photo) return res.status(404).json({ message: "Owned photo not found" });
    res.set("Cache-Control", "private, no-store");
    res.set("Content-Security-Policy", "default-src 'none'; sandbox");
    res.set(
      "Content-Disposition",
      `inline; filename="agrivision-record-${event._id}.${event.photoMime === "image/png" ? "png" : "jpg"}"`,
    );
    res
      .type(event.photoMime)
      .send(
        Buffer.isBuffer(event.photo)
          ? event.photo
          : Buffer.from(event.photo.value ? event.photo.value(true) : event.photo.buffer),
      );
  } catch (e) {
    next(e);
  }
});
router.post(
  "/seasons/:seasonId/close",
  validate(
    z
      .object({
        requestId,
        revision: z.number().int().nonnegative(),
        endDate: date.refine((v) => v <= indianDate()),
        expensesComplete: z.boolean(),
        receiptsComplete: z.boolean(),
      })
      .strict(),
  ),
  async (req, res, next) => {
    try {
      const current = await load(req);
      if (!current) return res.status(404).json({ message: "Season not found" });
      if (current.closureRequestId === req.body.requestId)
        return current.closureHash === requestHash(req.body)
          ? res.json({ success: true, data: { ...current, summary: summary(current) } })
          : res.status(409).json({ message: "Closure request values changed" });
      if (req.body.endDate < current.startDate || current.events.some((e) => e.date > req.body.endDate))
        return res.status(400).json({ message: "Closing date must cover all season records" });
      const { requestId: closureRequestId, revision, ...details } = req.body;
      const data = await Season.findOneAndUpdate(
        { _id: current._id, farmId: req.farm._id, status: "open", revision },
        {
          $set: {
            ...details,
            status: "closed",
            closureRequestId,
            closureHash: requestHash(req.body),
            closedAt: new Date(),
          },
          $inc: { revision: 1 },
        },
        { returnDocument: "after", lean: true },
      );
      if (!data) return res.status(409).json({ message: "Season changed; refresh before closing" });
      await signalDiary(data);
      res.json({ success: true, data: { ...data, summary: summary(data) } });
    } catch (e) {
      next(e);
    }
  },
);
router.get(
  "/seasons/:seasonId/export",
  validate(
    z
      .object({
        format: z.enum(["csv", "json"]).default("csv"),
        language: z.enum(["en", "ta"]).default("en"),
      })
      .strict(),
    "query",
  ),
  async (req, res, next) => {
    try {
      const data = await load(req);
      if (!data) return res.status(404).json({ message: "Season not found" });
      res.set("Cache-Control", "no-store");
      res.set(
        "Content-Disposition",
        `attachment; filename="agrivision-season-${data._id}.${req.validated.query.format}"`,
      );
      if (req.validated.query.format === "json")
        return res.json({
          schema: "agrivision-farm-season-1",
          basis: "farmer_entered_records",
          season: data,
          summary: summary(data),
        });
      res.type("text/csv; charset=utf-8").send(csv(data, req.validated.query.language));
    } catch (e) {
      next(e);
    }
  },
);
module.exports = router;
