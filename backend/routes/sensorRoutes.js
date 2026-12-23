const router = require("express").Router(),
  { randomBytes, createHash, timingSafeEqual } = require("node:crypto");
const { protect, authorize } = require("../middleware/authMiddleware"),
  { z, validate } = require("../middleware/validation");
const { Device, Measurement } = require("../models/FieldSensor"),
  Farm = require("../models/Farm");
const { quantities, validateReading } = require("../services/sensorEvidence"),
  { requestHash } = require("../services/farmLedger");
const id = z.string().regex(/^[a-f0-9]{24}$/i),
  hash = (key) => createHash("sha256").update(key).digest("hex");
router.post(
  "/measurements",
  require("express-rate-limit").rateLimit({
    windowMs: 60000,
    limit: 30,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  }),
  validate(z.object({ deviceId: id, readings: z.array(z.unknown()).min(1).max(50) }).strict()),
  async (req, res, next) => {
    try {
      const key = req.get("X-Device-Key") || "";
      if (!/^[a-f0-9]{64}$/.test(key))
        return res.status(401).json({ message: "Device authentication required" });
      const device = await Device.findOne({ _id: req.body.deviceId, active: true }).select("+keyHash").lean();
      if (
        !device ||
        !device.keyHash ||
        !/^[a-f0-9]{64}$/.test(device.keyHash) ||
        !timingSafeEqual(Buffer.from(hash(key), "hex"), Buffer.from(device.keyHash, "hex"))
      )
        return res.status(401).json({ message: "Device authentication required" });
      const entries = req.body.readings.map((input) => {
        try {
          return validateReading(input, device);
        } catch (e) {
          if (e.name === "ZodError")
            throw Object.assign(new Error("Invalid measurement fields"), { status: 422 });
          throw e;
        }
      });
      await Measurement.init();
      const results = [];
      for (const entry of entries) {
        const digest = requestHash({ ...entry, observedAt: entry.observedAt.toISOString() });
        let existing = await Measurement.findOne({ deviceId: device._id, sampleId: entry.sampleId }).lean();
        if (existing) {
          if (existing.requestHash !== digest)
            return res
              .status(409)
              .json({ message: "Sample identifier already used with different values", accepted: results });
          results.push({ sampleId: entry.sampleId, id: existing._id, duplicate: true });
          continue;
        }
        const reserved = await Device.findOneAndUpdate(
          { _id: device._id, active: true, keyHash: device.keyHash, count: { $lt: 10000 } },
          { $inc: { count: 1 } },
          { returnDocument: "after", lean: true },
        );
        if (!reserved)
          return res
            .status(409)
            .json({
              message: "Device credentials changed, revoked or10000sample storage limit reached",
              accepted: results,
            });
        try {
          const row = await Measurement.create({
            ...entry,
            deviceId: device._id,
            farmId: device.farmId,
            slot: reserved.count,
            requestHash: digest,
            receivedAt: new Date(),
            quantity: device.quantity,
            unit: device.unit,
            calibration: device.calibration,
          });
          results.push({ sampleId: row.sampleId, id: row._id, duplicate: false });
        } catch (e) {
          if (e.code !== 11000) throw e;
          existing = await Measurement.findOne({ deviceId: device._id, sampleId: entry.sampleId }).lean();
          if (!existing || existing.requestHash !== digest)
            return res.status(409).json({ message: "Conflicting sample identifier", accepted: results });
          results.push({ sampleId: entry.sampleId, id: existing._id, duplicate: true });
        }
      }
      await require("../services/farmEvidenceEvents")
        .recordEvent(
          device.farmId,
          "sensor",
          results.map((r) => String(r.id)),
          new Date(),
        )
        .catch(() => {});
      res
        .set("Cache-Control", "no-store")
        .json({ success: true, data: { accepted: results, physical_sensor_verified: false } });
    } catch (e) {
      next(e);
    }
  },
);
router.use(protect, authorize("farmer"));
router.use("/:farmId", async (req, res, next) => {
  if (!id.safeParse(req.params.farmId).success)
    return res.status(400).json({ message: "Invalid field identifier" });
  try {
    req.sensorFarm = await Farm.findOne({ _id: req.params.farmId, farmerId: req.user.id }).lean();
    if (!req.sensorFarm) return res.status(404).json({ message: "Field not found" });
    next();
  } catch (e) {
    next(e);
  }
});
router.get("/:farmId", async (req, res, next) => {
  try {
    res.json({
      success: true,
      data: {
        devices: await Device.find({ farmId: req.sensorFarm._id })
          .select("-keyHash")
          .sort({ createdAt: 1 })
          .limit(8)
          .lean(),
        evidence: await require("../services/sensorEvidence").recentSensorEvidence(req.sensorFarm._id),
      },
    });
  } catch (e) {
    next(e);
  }
});
router.get(
  "/:farmId/history",
  validate(z.object({ before: id.optional() }).strict(), "query"),
  async (req, res, next) => {
    try {
      const rows = await Measurement.find({
        farmId: req.sensorFarm._id,
        ...(req.query.before ? { _id: { $lt: req.query.before } } : {}),
      })
        .sort({ _id: -1 })
        .limit(101)
        .lean();
      const page = rows.slice(0, 100);
      res.json({
        success: true,
        data: {
          readings: page,
          nextCursor: rows.length > 100 ? String(page.at(-1)._id) : null,
          order: "received_history_with_explicit_observation_timestamps",
        },
      });
    } catch (e) {
      next(e);
    }
  },
);
router.post(
  "/:farmId/devices",
  validate(
    z
      .object({
        name: z.string().trim().min(1).max(100),
        quantity: z.enum(Object.keys(quantities)),
        calibration: z
          .object({
            method: z.string().trim().min(1).max(300),
            calibratedAt: z.iso.date(),
            reference: z.string().trim().min(1).max(200),
            depthCm: z.number().min(0).max(200).optional(),
          })
          .strict(),
      })
      .strict(),
  ),
  async (req, res, next) => {
    try {
      if (req.body.calibration.calibratedAt > require("../services/localDates").indianDate())
        return res.status(422).json({ message: "Calibration cannot be future dated" });
      await Device.init();
      const used = new Set(
        (await Device.find({ farmId: req.sensorFarm._id }).select("slot").lean()).map((d) => d.slot),
      );
      let slot = 1;
      while (used.has(slot) && slot <= 8) slot++;
      if (slot > 8)
        return res
          .status(409)
          .json({ message: "Eight device slots per field; rotate an existing device key instead" });
      const key = randomBytes(32).toString("hex");
      const row = await Device.create({
        ...req.body,
        farmId: req.sensorFarm._id,
        ownerId: req.user.id,
        slot,
        unit: quantities[req.body.quantity].unit,
        keyHash: hash(key),
        calibration: { ...req.body.calibration, verification: "owner_recorded_not_independently_verified" },
      });
      const object = row.toObject();
      delete object.keyHash;
      res
        .status(201)
        .set("Cache-Control", "no-store")
        .json({ success: true, data: { device: object, key } });
    } catch (e) {
      if (e.code === 11000) return res.status(409).json({ message: "Device slots changed; refresh" });
      next(e);
    }
  },
);
router.post("/:farmId/devices/:deviceId/:operation", async (req, res, next) => {
  try {
    if (!id.safeParse(req.params.deviceId).success || !["rotate", "revoke"].includes(req.params.operation))
      return res.status(400).json({ message: "Invalid device operation" });
    const key = req.params.operation === "rotate" ? randomBytes(32).toString("hex") : null;
    const row = await Device.findOneAndUpdate(
      { _id: req.params.deviceId, farmId: req.sensorFarm._id },
      { $set: key ? { active: true, keyHash: hash(key) } : { active: false } },
      { returnDocument: "after", lean: true },
    );
    if (!row) return res.status(404).json({ message: "Device not found" });
    delete row.keyHash;
    res
      .set("Cache-Control", "no-store")
      .json({ success: true, data: { device: row, ...(key ? { key } : {}) } });
  } catch (e) {
    next(e);
  }
});
module.exports = router;
