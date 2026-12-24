const {
  processSatellite,
  allowedLayers: layerNames,
  matchingPreview,
} = require("../services/satelliteObservations");
const SatelliteCollection = require("../models/SatelliteCollection");
const SatellitePreview = require("../models/SatellitePreview");
const router = require("express").Router();
const Farm = require("../models/Farm");
const Observation = require("../models/Observation");
const { protect } = require("../middleware/authMiddleware");
const { z, validate } = require("../middleware/validation");
const { comparableDates, summarizeVegetation } = require("../services/vegetationSeries");
const { satelliteEvidence } = require("../services/satelliteEvidence");
const { intelligence } = require("../services/intelligenceService");
const { rateLimit } = require("express-rate-limit");
const { recordRainfall, recordSignals } = require("../services/farmEvidenceEvents");
router.use(protect);

const commodityRequest = (req) => /^\/commodity(?:\/|$)/i.test(req.path);
const storedRead = (req) =>
  req.method === "GET" &&
  /^\/[^/]+\/(observations|vegetation|twin|radar\/products|satellite\/collection)\/?$/i.test(req.path);

// Pictures that are already processed and stored. Showing one costs a single indexed read and never reaches a provider.
const savedImagery = (req) =>
  req.method === "GET" &&
  /^\/[^/]+\/(radar\/products\/[a-f\d]{64}\/(?:VV_DB|VH_DB|VV_VH_DB)|satellite\/previews(?:\/[a-f\d]{24}\/[A-Z]+)?)\/?$/i.test(
    req.path,
  );

// The brief is polled while sources load. It reuses saved evidence and shares provider calls, so it has its own budget.
const briefRead = (req) => req.method === "GET" && /^\/[^/]+\/brief\/?$/i.test(req.path);
// Farmers often share one mobile or village connection, so signed-in budgets follow the account.
const accountKey = (req) => req.user.id;
const briefLimiter = rateLimit({
  windowMs: 60000,
  limit: 40,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: accountKey,
  skip: (req) => !briefRead(req),
  message: { success: false, message: "Too many farm intelligence requests. Try again later." },
});

const intelligenceLimiter = rateLimit({
  windowMs: 60000,
  limit: 12,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: accountKey,
  skip: (req) => commodityRequest(req) || storedRead(req) || savedImagery(req) || briefRead(req),
  message: {
    success: false,
    message: "Too many farm intelligence requests. Try again later.",
  },
});

const commodityLimiter = rateLimit({
  windowMs: 60000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: accountKey,
  skip: (req) => !commodityRequest(req),
  message: {
    success: false,
    message: "Too many commodity requests. Try again later.",
  },
});

const storedReadLimiter = rateLimit({
  windowMs: 60000,
  limit: 12,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: accountKey,
  skip: (req) => !storedRead(req),
  message: { success: false, message: "Too many observation history requests. Try again later." },
});

const savedImageryLimiter = rateLimit({
  windowMs: 60000,
  limit: 120,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: accountKey,
  skip: (req) => !savedImagery(req),
  message: { success: false, message: "Too many saved image requests. Try again later." },
});

// The browser may keep a picture but must ask again before showing it, so sign-out and ownership still apply.
function revalidatedImage(req, res, tag) {
  res.set({
    "Cache-Control": "private, no-cache",
    ETag: `"${tag}"`,
    "X-Content-Type-Options": "nosniff",
  });
  return req.fresh;
}

router.use(intelligenceLimiter, commodityLimiter, storedReadLimiter, savedImageryLimiter, briefLimiter);
router.get("/readiness", async (req, res, next) => {
  try {
    const data = await require("../services/operationalReadiness").readiness();
    res
      .status(data.status === "unavailable" ? 503 : 200)
      .json({ success: data.status !== "unavailable", data });
  } catch (e) {
    next(e);
  }
});
router.get("/sources", async (req, res, next) => {
  try {
    const sources = require("../services/agriculturalSources").sources;
    const saved = await require("../models/ProviderSnapshot").aggregate([
      {
        $group: {
          _id: "$sourceId",
          snapshots: { $sum: { $cond: [{ $eq: ["$kind", "source_state"] }, 0, 1] } },
          bytes: { $sum: "$bytes" },
          lastSuccessAt: { $max: "$lastSuccessAt" },
          lastFailureAt: { $max: "$lastFailureAt" },
          oldestRetrieval: { $min: "$retrievedAt" },
        },
      },
    ]);
    const ingestions = await require("../models/DatasetIngestion")
      .find()
      .select(
        "sourceId artifactSha256 sourceUrl license permissionStatus version observationYears coverage units recordCount recordKind validationState updatedAt",
      )
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean();
    res.json({
      success: true,
      data: sources.map((source) => {
        const state = saved.find((row) => row._id === source.id);
        return {
          ...source,
          persistence: state || { snapshots: 0 },
          ingestions: ingestions.filter((row) => row.sourceId === source.id),
          status: state?.snapshots
            ? "saved_evidence"
            : state?.lastFailureAt
              ? "provider_unavailable"
              : "no_saved_coverage",
        };
      }),
    });
  } catch (e) {
    next(e);
  }
});
router.param("id", async (req, res, next, id) => {
  if (!/^[a-f\d]{24}$/i.test(id))
    return res.status(400).json({ success: false, message: "Invalid identifier" });
  try {
    req.farm = await Farm.findOne({ _id: id, farmerId: req.user.id });
    if (!req.farm) return res.status(404).json({ success: false, message: "Farm not found" });
    next();
  } catch (error) {
    next(error);
  }
});
const dates = { start_date: z.iso.date(), end_date: z.iso.date() };
const selection = {
  ...dates,
  sensor: z.enum(["sentinel-2", "landsat"]).default("sentinel-2"),
  max_cloud: z.number().min(0).max(100).default(30),
};
const historyQuery = z
  .object({
    limit: z
      .string()
      .regex(/^[1-9]\d{0,2}$/)
      .transform(Number)
      .pipe(z.number().max(100))
      .optional(),
    cursor: z
      .string()
      .max(60)
      .refine((value) => {
        const [date, id, extra] = value.split("~");
        return (
          extra === undefined && z.iso.datetime().safeParse(date).success && /^[a-f\d]{24}$/i.test(id ?? "")
        );
      })
      .optional(),
    start_date: dates.start_date.optional(),
    end_date: dates.end_date.optional(),
    sensor: selection.sensor.unwrap().optional(),
  })
  .strict()
  .refine((query) => !query.start_date || !query.end_date || query.start_date <= query.end_date, {
    message: "Start date must precede the end date",
  });

async function observationPage(farmId, query, projection) {
  const { limit = 100, cursor, start_date, end_date, sensor } = query;
  const filter = { farmId };
  if (sensor) filter.sensor = sensor;
  if (start_date || end_date)
    filter.acquiredAt = {
      ...(start_date ? { $gte: new Date(start_date + "T00:00:00.000Z") } : {}),
      ...(end_date ? { $lte: new Date(end_date + "T23:59:59.999Z") } : {}),
    };
  if (cursor) {
    const [date, id] = cursor.split("~");
    const acquiredAt = new Date(date);
    filter.$or = [{ acquiredAt: { $lt: acquiredAt } }, { acquiredAt, _id: { $lt: id } }];
  }
  const rows = await Observation.find(filter, projection)
    .sort({ acquiredAt: -1, _id: -1 })
    .limit(limit + 1)
    .lean();
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    page,
    next_cursor: rows.length > limit && last ? last.acquiredAt.toISOString() + "~" + last._id : null,
  };
}
const invoke = (path, body) => async (req, res) => {
  try {
    res.json({ success: true, data: await intelligence(path, body(req)) });
  } catch {
    res.status(503).json({
      success: false,
      data: { status: "unavailable" },
      message: "Scientific service unavailable; no substitute values generated",
    });
  }
};
const coords = (req) => ({
  longitude: req.farm.location.coordinates[0],
  latitude: req.farm.location.coordinates[1],
});
router.get("/:id/radar/products", async (req, res, next) => {
  try {
    res.set("Cache-Control", "private, no-store");
    res.json({ success: true, data: await require("../services/radarProducts").list(req.farm) });
  } catch (error) {
    next(error);
  }
});
router.post(
  "/:id/radar/process",
  validate(z.object({ item_id: z.string().regex(/^[A-Za-z0-9_.-]{1,180}$/) }).strict()),
  async (req, res, next) => {
    try {
      const result = await require("../services/radarProducts").processProduct(
        req.farm,
        req.validated.body.item_id,
      );
      if (result.unavailable)
        return res
          .status(503)
          .json({ success: false, message: result.unavailable.reason, data: result.unavailable });
      res
        .status(result.duplicate ? 200 : 201)
        .json({ success: true, data: result.product, duplicate: result.duplicate });
    } catch (error) {
      next(error);
    }
  },
);
router.get("/:id/radar/products/:key/:layer", async (req, res, next) => {
  try {
    const png = await require("../services/radarProducts").image(req.farm, req.params.key, req.params.layer);
    if (!png) return res.status(404).json({ success: false, message: "Radar layer not found" });
    // The product key is a hash of its inputs, so a stored picture never changes.
    if (revalidatedImage(req, res, `${req.params.key}-${req.params.layer}`)) return res.status(304).end();
    res.type("image/png").send(png);
  } catch (error) {
    next(error);
  }
});
router.post(
  "/:id/radar/search",
  validate(
    z
      .object({ ...dates })
      .strict()
      .refine(
        (v) =>
          v.start_date <= v.end_date && Date.parse(v.end_date) - Date.parse(v.start_date) <= 31 * 86400000,
        "Use a past UTC interval of at most31days",
      ),
  ),
  invoke("/radar/search", (req) => ({ ...req.body, geometry: req.farm.boundaries.toObject() })),
);
const publicCollection = (job) =>
  job && {
    catchupCursor: job.catchupCursor || null,
    catchupWindows: job.catchupWindows || 0,
    enabled: job.enabled,
    sensor: job.sensor,
    nextAt: job.nextAt,
    lastSuccess: job.lastSuccess,
    collectionVersion: job.collectionVersion || null,
    lastError: job.lastError,
    failures: job.failures || 0,
    lastAttemptAt: job.lastAttemptAt || null,
    lastCatalogueAt: job.lastCatalogueAt || null,
    pending: job.pending.length,
    completed: job.completed,
    skipped: job.skipped.length,
    window: job.window,
    historyStart: job.historyStart || null,
    historyCursor: job.historyCursor || null,
    historyCompleted: job.historyCompleted === true,
    historicalWindows: job.historicalWindows || 0,
    totalProcessed: job.totalProcessed || 0,
    active: !!job.leaseUntil && +job.leaseUntil > Date.now(),
  };
router.get("/:id/satellite/collection", async (req, res, next) => {
  try {
    const job = await SatelliteCollection.findOne({ farmId: req.farm.id }).lean();
    if (!job) return res.json({ success: true, data: null });

    const rows = await Observation.find({
      farmId: req.farm.id,
      sensor: job.sensor,
    })
      .sort({ acquiredAt: -1 })
      .limit(1000)
      .lean();

    const ndvi = comparableDates(rows, "NDVI");
    const ndmi = comparableDates(rows, "NDMI");

    const span = ndvi.length > 1 ? (+ndvi.at(-1).time - +ndvi[0].time) / 86400000 : 0;

    res.json({
      success: true,
      data: {
        ...publicCollection(job),
        quality: {
          storedScenes: rows.length,
          usableNDVIDates: ndvi.length,
          usableNDMIDates: ndmi.length,
          historySpanDays: Math.floor(span),
          forecastHistoryReady: ndvi.length >= 12 && span >= 60,
          latestUsableDate: ndvi.at(-1)?.date || null,
          countLimited: rows.length === 1000,
        },
      },
    });
  } catch (error) {
    next(error);
  }
});
router.put(
  "/:id/satellite/collection",
  validate(
    z
      .object({
        enabled: z.boolean(),
        sensor: z.enum(["sentinel-2", "landsat"]),
      })
      .strict(),
  ),
  async (req, res, next) => {
    try {
      const { enabled, sensor } = req.validated.body;
      if (enabled) {
        const { validateFarm } = require("../services/farmAssessment");
        const reason = validateFarm(req.farm);

        if (reason)
          return res.status(400).json({
            success: false,
            message: reason,
          });
      }

      const farmId = req.farm.id;
      const collectionVersion = sensor === "sentinel-2" ? "sentinel-2-c1-l2a" : "landsat-c2-l2";
      const current = await SatelliteCollection.findOne({ farmId });
      if (!current) {
        if (!enabled) return res.json({ success: true, data: null });
        await SatelliteCollection.init();
        const job = await SatelliteCollection.create({
          farmId,
          enabled,
          sensor,
          collectionVersion,
          nextAt: new Date(),
        });
        return res.json({ success: true, data: publicCollection(job) });
      }
      const changed = sensor !== current.sensor;
      const filter = changed
        ? { _id: current.id, leaseUntil: null, updatedAt: current.updatedAt }
        : { _id: current.id, sensor };
      const updates = { enabled, sensor };
      if (changed) updates.collectionVersion = collectionVersion;
      if (enabled && (!current.enabled || changed)) updates.nextAt = new Date();
      if (changed)
        Object.assign(updates, {
          pending: [],
          skipped: [],
          completed: 0,
          failures: 0,
          lastSuccess: null,
          lastError: null,
          lastAttemptAt: null,
          lastCatalogueAt: null,
          monitoringSince: null,
          successfulDailyScans: [],
          window: {},
          historyStart: null,
          historyCursor: null,
          historyCompleted: false,
          historicalWindows: 0,
          totalProcessed: 0,
        });
      const job = await SatelliteCollection.findOneAndUpdate(
        filter,
        { $set: updates },
        { returnDocument: "after" },
      );
      if (!job)
        return res.status(409).json({
          success: false,
          message: "Collection changed or is processing. Refresh its status and retry.",
        });
      return res.json({ success: true, data: publicCollection(job) });
    } catch (error) {
      if (error.code === 11000)
        return res
          .status(409)
          .json({ success: false, message: "Collection already configured. Refresh its status and retry." });
      next(error);
    }
  },
);
router.post(
  "/:id/weather",
  validate(z.object({ start_date: z.iso.date().optional(), end_date: z.iso.date().optional() }).strict()),
  async (req, res) => {
    const result = await intelligence("/weather", { ...coords(req), ...req.body }).catch(() => null);
    if (!result)
      return res.status(503).json({
        success: false,
        data: { status: "unavailable" },
        message: "Scientific service unavailable; no substitute values generated",
      });
    if (!req.body.start_date && !req.body.end_date)
      await recordSignals(req.farm._id, {
        weather: require("../services/farmAssessment").weatherAssessment(result),
      });
    res.json({ success: true, data: result });
  },
);
router.post(
  "/:id/climate-comparison",
  validate(z.object({ ...dates, baseline_year: z.number().int().min(1940).max(2100) }).strict()),
  invoke("/climate-comparison", (req) => ({ ...coords(req), ...req.body })),
);
router.post(
  "/:id/rainfall-context",
  validate(z.object({}).strict()),
  (req, res, next) => {
    const reason = require("../services/farmAssessment").validateFarm(req.farm);
    if (reason) return res.json({ success: true, data: { status: "unavailable", reason } });
    return next();
  },
  async (req, res) => {
    const result = await intelligence("/rainfall-context", coords(req)).catch(() => null);
    if (!result)
      return res.status(503).json({
        success: false,
        data: { status: "unavailable" },
        message: "Scientific service unavailable; no substitute values generated",
      });
    await recordRainfall(req.farm._id, result);
    res.json({ success: true, data: result });
  },
);
router.post("/:id/soil", validate(z.object({}).strict()), invoke("/soil", coords));
router.post("/:id/satellite/search", validate(z.object(selection).strict()), async (req, res, next) => {
  try {
    const result = await intelligence("/satellite/search", {
      ...req.body,
      geometry: req.farm.boundaries.toObject(),
    });
    if (!Array.isArray(result.observations) || !result.observations.length)
      return res.json({ success: true, data: result });
    const ids = result.observations
      .map((item) => item.item_id)
      .filter((id) => typeof id === "string")
      .slice(0, 90);
    const saved = await Observation.find({
      farmId: req.farm.id,
      sensor: req.body.sensor,
      itemId: { $in: ids },
    })
      .select("itemId")
      .lean();
    const stored = new Set(saved.map((row) => row.itemId));
    res.json({
      success: true,
      data: {
        ...result,
        observations: result.observations.map((item) => ({ ...item, stored: stored.has(item.item_id) })),
      },
    });
  } catch (error) {
    if (error.name === "TimeoutError" || error.name === "TypeError")
      return res.status(503).json({ success: false, message: "Satellite search unavailable or timed out" });
    next(error);
  }
});
router.get("/:id/satellite/previews", validate(historyQuery, "query"), async (req, res, next) => {
  try {
    const { page: observations, next_cursor } = await observationPage(
      req.farm.id,
      req.validated.query,
      "acquiredAt processedAt spatialState",
    );
    const rows = await SatellitePreview.find({
      farmId: req.farm.id,
      _id: { $in: observations.map((row) => row._id) },
    })
      .select("metadata processedAt")
      .lean();
    const byId = new Map(rows.map((row) => [String(row._id), row]));
    res.json({
      success: true,
      next_cursor,
      data: observations.flatMap((observation) => {
        const row = byId.get(String(observation._id));
        return observation.spatialState !== "empty" && matchingPreview(observation, row)
          ? [{ ...row.metadata, id: String(row._id) }]
          : [];
      }),
    });
  } catch (error) {
    next(error);
  }
});
router.get("/:id/satellite/previews/:observation/:layer", async (req, res, next) => {
  try {
    const { observation, layer } = req.params;
    if (!/^[a-f\d]{24}$/i.test(observation) || !layerNames.includes(layer))
      return res.status(400).json({ success: false, message: "Invalid observation or layer" });
    const parent = await Observation.findOne({ _id: observation, farmId: req.farm.id })
      .select("processedAt spatialState")
      .lean();
    if (!parent) return res.status(404).json({ success: false, message: "Observation not found" });
    const tag = `${observation}-${layer}-${Number(parent.processedAt)}`;
    if (parent.spatialState !== "empty" && revalidatedImage(req, res, tag)) return res.status(304).end();
    const preview = await SatellitePreview.findOne({ _id: observation, farmId: req.farm.id }).select(
      "processedAt metadata.processed_at layers." + layer,
    );
    const png =
      parent.spatialState !== "empty" && matchingPreview(parent, preview) && preview.layers?.get(layer);
    if (!png) {
      res.removeHeader("ETag");
      return res.status(404).json({ success: false, message: "Spatial layer unavailable" });
    }
    res.type("image/png").send(Buffer.from(png));
  } catch (error) {
    next(error);
  }
});
router.post(
  "/:id/satellite/process",
  validate(z.object({ ...selection, item_id: z.string().regex(/^[A-Za-z0-9_.-]{1,180}$/) }).strict()),
  async (req, res, next) => {
    try {
      const result = await processSatellite(req.farm, req.body);
      res.json({ success: true, data: result });
    } catch (error) {
      if (error.status === 502)
        return res.status(502).json({ success: false, message: "Invalid provider observation" });
      if (error.name === "TimeoutError" || error.name === "TypeError")
        return res
          .status(503)
          .json({ success: false, message: "Satellite processing unavailable or timed out" });
      next(error);
    }
  },
);
router.get(
  "/:id/vegetation",
  validate(z.object({ sensor: z.enum(["sentinel-2", "landsat"]).default("sentinel-2") }).strict(), "query"),
  async (req, res, next) => {
    try {
      const now = new Date();
      const rows = await Observation.find({
        farmId: req.farm.id,
        sensor: req.validated.query.sensor,
        acquiredAt: { $lte: now },
      })
        .sort({ acquiredAt: -1 })
        .limit(400)
        .lean();
      const { periods, series } = summarizeVegetation(rows);
      const latest = satelliteEvidence(rows, req.validated.query.sensor, now).ndmi;
      const previous = latest.change;
      const recommendation =
        latest.status === "available" && previous && previous.difference <= -0.1
          ? {
              date: latest.date,
              source: latest.source,
              previous_date: previous.previous_date,
              ndmi_change: previous.difference,
              action: "Check recent field conditions and irrigation records before changing management.",
              reason: "NDMI declined by at least 0.1 between the two retained dates.",
              limitations:
                "This screening threshold does not establish drought or crop stress. Crop development, clouds and field operations may affect NDMI.",
            }
          : null;
      res.json({
        success: true,
        data: {
          status: periods.length ? "available" : "unavailable",
          sensor: req.validated.query.sensor,
          periods,
          series,
          recommendation,
          reason: periods.length ? undefined : "No same-sensor index observations with at least 50% coverage",
          limitations:
            "Each index uses its latest processing method, one sample per UTC day, and at least 50% valid coverage. Monthly medians require two dates. Historical ranges require six dates across at least two prior years in the same month.",
        },
      });
    } catch (error) {
      next(error);
    }
  },
);
router.get("/:id/observations", validate(historyQuery, "query"), async (req, res, next) => {
  try {
    const { page, next_cursor } = await observationPage(req.farm.id, req.validated.query);
    res.json({ success: true, data: page, next_cursor });
  } catch (error) {
    next(error);
  }
});
router.post(
  "/:id/forecast",
  validate(
    z
      .object({
        forecast_days: z.number().int().min(1).max(30).default(7),
        sensor: z.enum(["sentinel-2", "landsat"]).default("sentinel-2"),
      })
      .strict(),
  ),
  async (req, res) => {
    try {
      const { sensor, forecast_days } = req.body;
      const rows = await Observation.find({ farmId: req.farm.id, sensor, acquiredAt: { $lte: new Date() } })
        .sort({ acquiredAt: -1 })
        .limit(1000);
      const observations = comparableDates(rows, "NDVI").map(({ time, value, coverage }) => ({
        acquired_at: time.toISOString(),
        ndvi: value,
        valid_coverage: coverage,
        source: sensor,
      }));
      res.json({
        success: true,
        data: await intelligence("/growth-forecast", {
          farm_id: req.farm.id,
          observations,
          forecast_days,
          as_of: new Date().toISOString().slice(0, 10),
          ...coords(req),
        }),
      });
    } catch {
      res.status(503).json({ success: false, message: "Forecast service unavailable" });
    }
  },
);
router.get("/:id/brief", async (req, res, next) => {
  try {
    const [data, tasks, row] = await Promise.all([
      require("../services/farmBrief").farmBrief(req.farm),
      require("../models/ActionTask")
        .find({ assignedTo: req.user.id, status: { $ne: "completed" } })
        .select("title deadline status")
        .sort({ deadline: 1, _id: -1 })
        .limit(5)
        .lean(),
      // The newest clear picture travels with the brief, so opening a field needs no further image requests.
      Observation.findOne({
        farmId: req.farm._id,
        validCoverage: { $gte: 0.5 },
        "result.collection": { $in: ["sentinel-2-c1-l2a", "landsat-c2-l2"] },
      })
        .sort({ acquiredAt: -1 })
        .select("processedAt spatialState")
        .lean(),
    ]);
    const preview =
      row && row.spatialState !== "empty"
        ? await SatellitePreview.findOne({ _id: row._id, farmId: req.farm._id })
            .select("processedAt metadata layers.RGB layers.NDVI")
            .lean()
        : null;
    const url = (layer) => {
      const png = preview.layers?.[layer];
      return png ? "data:image/png;base64," + Buffer.from(png.buffer || png).toString("base64") : null;
    };
    const image = matchingPreview(row || {}, preview)
      ? { ...preview.metadata, id: String(row._id), urls: { RGB: url("RGB"), NDVI: url("NDVI") } }
      : null;
    if (!data.pending.length && data.sources)
      await recordSignals(req.farm._id, {
        weather: data.sources.weather,
        market: data.sources.market,
        cropWater: data.crop_water,
      });
    const { plan, preparing } = await require("../services/farmBrief").todaysPlan(req.farm, {
      ready: !data.pending.length && !!data.sources,
      prepare: req.query.plan === "1",
    });
    if (preparing) data.pending.push("plan");
    res
      .set("Cache-Control", "private, no-store")
      .json({ success: true, data: { ...data, image, plan, tasks } });
  } catch (error) {
    next(error);
  }
});
router.get("/:id/assessment", async (req, res, next) => {
  try {
    const { assessFarm } = require("../services/farmAssessment");
    const data = await assessFarm(req.farm);
    await recordSignals(req.farm._id, {
      weather: data.sources?.weather,
      market: data.sources?.market,
      cropWater: data.crop_water,
    });
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

require("./cropRoutes").registerCropRoutes(router);
require("./farmTwinRoutes").registerFarmTwinRoutes(router);

router.get(
  "/yield-domain",
  invoke("/yield-domain", () => undefined),
);
router.post(
  "/:id/rice-research",
  validate(z.object({ index: z.number().int().min(0).max(11) }).strict()),
  async (req, res) => {
    if (process.env.NODE_ENV === "production" || process.env.RICE_RESEARCH_ENABLED !== "true")
      return res.json({
        success: true,
        data: { status: "unavailable", reason: "research_artifact_unavailable" },
      });
    if (require("../services/cropWater").normalizeCrop(req.farm.cropType) !== "rice")
      return res.json({ success: true, data: { status: "unavailable", reason: "unsupported_crop" } });
    try {
      const data = await intelligence("/rice-research?index=" + req.body.index);
      res.set("Cache-Control", "private, no-store").json({ success: true, data });
    } catch {
      res.status(503).json({ success: false, message: "Research sample unavailable" });
    }
  },
);
router.post(
  "/:id/yield",
  validate(
    z
      .object({
        crop_type: z.string().trim().min(1).max(80),
        region: z.string().trim().min(3).max(100),
        season: z.string().trim().min(1).max(50),
        year: z.number().int().min(1960).max(2100),
      })
      .strict(),
  ),
  async (req, res, next) => {
    try {
      if (
        req.farm.areaSource !== "boundary_geodesic_estimate" ||
        !Number.isFinite(req.farm.area) ||
        req.farm.area <= 0
      )
        return res.json({
          success: true,
          data: {
            status: "unavailable",
            reason: "Register a farm with a server-verified boundary area first",
          },
        });
      const normalizeContext = (value) =>
        String(value ?? "")
          .trim()
          .toLowerCase()
          .replace(/\s+/g, " ");

      const registeredCrop = normalizeContext(req.farm.cropType);
      const registeredDistrict = normalizeContext(req.farm.district);

      const requestedCrop = normalizeContext(req.body.crop_type);
      const requestedRegion = normalizeContext(req.body.region);

      if (!registeredCrop || !registeredDistrict || req.farm.districtSource !== "user_entered")
        return res.json({
          success: true,
          data: {
            status: "unavailable",
            reason: "The registered farm requires a crop and district.",
          },
        });

      if (requestedCrop !== registeredCrop || requestedRegion !== `tamil nadu/${registeredDistrict}`)
        return res.status(400).json({
          success: false,
          message: "Historical yield must match the registered farm crop and district.",
        });

      const locationError = require("../services/farmAssessment").validateFarm(req.farm);
      if (locationError)
        return res.json({ success: true, data: { status: "unavailable", reason: locationError } });

      res.json({
        success: true,
        data: await intelligence("/predict-yield", { ...req.body, area_hectares: req.farm.area }),
      });
    } catch (error) {
      next(error);
    }
  },
);
router.use("/commodity", require("./commodityRoutes"));
module.exports = router;
