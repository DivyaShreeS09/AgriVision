const router = require("express").Router(),
  Case = require("../models/CropCase"),
  Farm = require("../models/Farm");
const { protect, authorize } = require("../middleware/authMiddleware"),
  { z, validate } = require("../middleware/validation"),
  { requestHash } = require("../services/farmLedger");
const id = z.string().regex(/^[a-f0-9]{24}$/i),
  uuid = z.uuid(),
  note = z.string().trim().min(1).max(1500);
const photo = z.object({ seasonId: id, eventId: id }).strict();
const symptoms = z
  .object({
    startedDate: z.iso.date(),
    parts: z
      .array(z.enum(["leaf", "stem", "root", "flower", "fruit", "whole_plant"]))
      .min(1)
      .max(6),
    signs: z
      .array(z.enum(["wilting", "spots", "discoloration", "lesions", "stunting", "other", "unknown"]))
      .min(1)
      .max(7),
    distribution: z.enum(["scattered", "edge", "whole_field", "unknown"]),
    description: note,
  })
  .strict();
const staff = (user) => ["admin", "superadmin"].includes(user.role),
  access = (user) => ({ $or: [{ ownerId: user.id }, { reviewerId: user.id, reviewConsent: true }] });
async function checkedPhoto(farmId, input) {
  if (!input) return null;
  const season = await require("../models/FarmSeason")
    .findOne({ _id: input.seasonId, farmId })
    .select("events._id events.photoSha256 events.voidedAt")
    .lean();
  const event = season?.events.find((e) => String(e._id) === input.eventId && e.photoSha256 && !e.voidedAt);
  if (!event)
    throw Object.assign(new Error("Choose an unvoided owner-uploaded diary photograph from this field"), {
      status: 422,
    });
  return { ...input, sha256: event.photoSha256 };
}
router.use(protect);
router.get("/", validate(z.object({ farmId: id.optional() }).strict(), "query"), async (req, res, next) => {
  try {
    if (req.query.farmId && !(await Farm.exists({ _id: req.query.farmId, farmerId: req.user.id })))
      return res.status(404).json({ message: "Field not found" });
    const rows = await Case.find({
      ...access(req.user),
      ...(req.query.farmId ? { farmId: req.query.farmId } : {}),
    })
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean();
    res.json({
      success: true,
      data: rows.map((row) => ({
        ...row,
        canManage: String(row.ownerId) === req.user.id,
        canReview: staff(req.user) && row.reviewConsent && String(row.reviewerId) === req.user.id,
        reviewer_verification:
          "Designated application staff; professional qualifications not independently verified",
        research_use_authorized: false,
      })),
    });
  } catch (e) {
    next(e);
  }
});
router.post(
  "/",
  authorize("farmer"),
  validate(
    z
      .object({
        requestId: uuid,
        farmId: id,
        crop: z.string().trim().min(1).max(100),
        symptoms,
        photoRef: photo.optional(),
      })
      .strict(),
  ),
  async (req, res, next) => {
    try {
      if (!(await Farm.exists({ _id: req.body.farmId, farmerId: req.user.id })))
        return res.status(404).json({ message: "Field not found" });
      if (req.body.symptoms.startedDate > require("../services/localDates").indianDate())
        return res.status(422).json({ message: "Symptom onset cannot be future dated" });
      const digest = requestHash(req.body),
        existing = await Case.findOne({ farmId: req.body.farmId, requestId: req.body.requestId }).lean();
      if (existing)
        return existing.requestHash === digest
          ? res.json({ success: true, data: existing })
          : res.status(409).json({ message: "Case request ID already used" });
      const photoRef = await checkedPhoto(req.body.farmId, req.body.photoRef);
      await Case.init();
      const used = new Set(
        (await Case.find({ farmId: req.body.farmId }).select("slot").lean()).map((c) => c.slot),
      );
      let slot = 1;
      while (used.has(slot) && slot <= 100) slot++;
      if (slot > 100) return res.status(409).json({ message: "Field case storage limit reached" });
      res
        .status(201)
        .json({
          success: true,
          data: await Case.create({
            ...req.body,
            ownerId: req.user.id,
            slot,
            photoRef,
            requestHash: digest,
            events: [
              {
                id: req.body.requestId,
                kind: "opened",
                at: new Date(),
                actorId: req.user.id,
                note: "Owner-entered symptoms; no automated diagnosis",
              },
            ],
          }),
        });
    } catch (e) {
      if (e.code === 11000)
        return res.status(409).json({ message: "Case allocation changed; retry the same request" });
      next(e);
    }
  },
);
router.use("/:caseId", async (req, res, next) => {
  if (!id.safeParse(req.params.caseId).success)
    return res.status(400).json({ message: "Invalid case identifier" });
  try {
    req.cropCase = await Case.findOne({ _id: req.params.caseId, ...access(req.user) }).lean();
    if (!req.cropCase) return res.status(404).json({ message: "Case not found" });
    next();
  } catch (e) {
    next(e);
  }
});
router.put(
  "/:caseId/sharing",
  validate(
    z
      .object({ revision: z.number().int().nonnegative(), consent: z.boolean(), reviewerId: id.optional() })
      .strict(),
  ),
  async (req, res, next) => {
    try {
      const current = req.cropCase;
      if (String(current.ownerId) !== req.user.id)
        return res.status(403).json({ message: "Only the owner controls sharing" });
      if (
        req.body.consent &&
        (!req.body.reviewerId ||
          !(await require("../models/User").exists({
            _id: req.body.reviewerId,
            role: { $in: ["admin", "superadmin"] },
          })))
      )
        return res
          .status(422)
          .json({
            message:
              "A designated existing application staff reviewer is required; no professional credential verification is implied",
          });
      if (req.body.consent && current.events.length >= 100)
        return res.status(409).json({ message: "Case history limit reached; sharing may still be revoked" });
      const now = new Date(),
        data = await Case.findOneAndUpdate(
          { _id: current._id, ownerId: req.user.id, revision: req.body.revision },
          {
            $set: {
              reviewConsent: req.body.consent,
              reviewerId: req.body.consent ? req.body.reviewerId : null,
              consentChangedAt: now,
            },
            $inc: { revision: 1 },
            ...(current.events.length < 100
              ? {
                  $push: {
                    events: {
                      id: require("crypto").randomUUID(),
                      kind: req.body.consent ? "consent_granted" : "consent_revoked",
                      at: now,
                      actorId: req.user.id,
                    },
                  },
                }
              : {}),
          },
          { returnDocument: "after", lean: true },
        );
      if (!data) return res.status(409).json({ message: "Case changed; refresh" });
      res.json({ success: true, data });
    } catch (e) {
      next(e);
    }
  },
);
router.post(
  "/:caseId/events",
  validate(
    z
      .object({
        requestId: uuid,
        revision: z.number().int().nonnegative(),
        kind: z.enum(["follow_up", "review", "close"]),
        note,
        disposition: z
          .enum(["more_evidence", "field_visit", "laboratory_referral", "observation_reviewed"])
          .optional(),
        photoRef: photo.optional(),
      })
      .strict(),
  ),
  async (req, res, next) => {
    try {
      const current = req.cropCase,
        body = req.body,
        owner = String(current.ownerId) === req.user.id;
      if (
        body.kind === "review" &&
        (!staff(req.user) || String(current.reviewerId) !== req.user.id || !current.reviewConsent)
      )
        return res
          .status(403)
          .json({ message: "Only the consented designated staff reviewer may review this case" });
      if (body.kind !== "review" && !owner)
        return res.status(403).json({ message: "Only the owner may add follow-up or close the case" });
      if (body.kind === "review" && !body.disposition)
        return res.status(422).json({ message: "Select an evidence-review disposition" });
      if (!owner && body.photoRef)
        return res.status(403).json({ message: "Only the owner attaches field photographs" });
      const digest = requestHash(body),
        existing = current.events.find((e) => e.id === body.requestId);
      if (existing)
        return existing.requestHash === digest
          ? res.json({ success: true, data: current })
          : res.status(409).json({ message: "Event request ID already used" });
      const photoRef = await checkedPhoto(current.farmId, body.photoRef);
      const data = await Case.findOneAndUpdate(
        {
          _id: current._id,
          revision: body.revision,
          status: { $ne: "closed" },
          "events.id": { $ne: body.requestId },
          "events.99": { $exists: false },
          ...(body.kind === "review"
            ? { reviewConsent: true, reviewerId: req.user.id }
            : { ownerId: req.user.id }),
        },
        {
          $set: {
            status:
              body.kind === "close"
                ? "closed"
                : body.kind === "review" && body.disposition === "more_evidence"
                  ? "awaiting_farmer"
                  : body.kind === "review"
                    ? "reviewed"
                    : "open",
          },
          $inc: { revision: 1 },
          $push: {
            events: {
              id: body.requestId,
              requestHash: digest,
              kind: body.kind,
              note: body.note,
              disposition: body.disposition,
              photoRef,
              at: new Date(),
              actorId: req.user.id,
              verification: "Human-entered review; no validated diagnosis or treatment prescription",
            },
          },
        },
        { returnDocument: "after", lean: true },
      );
      if (!data) return res.status(409).json({ message: "Case closed or changed; refresh" });
      res.json({ success: true, data });
    } catch (e) {
      next(e);
    }
  },
);
router.get(
  "/:caseId/photo",
  validate(z.object({ eventId: uuid.optional() }).strict(), "query"),
  async (req, res, next) => {
    try {
      const ref = req.query.eventId
        ? req.cropCase.events.find((e) => e.id === req.query.eventId)?.photoRef
        : req.cropCase.photoRef;
      if (!ref) return res.status(404).json({ message: "Photograph not found" });
      const season = await require("../models/FarmSeason")
          .findOne({ _id: ref.seasonId, farmId: req.cropCase.farmId })
          .select("+events.photo")
          .lean(),
        event = season?.events.find((e) => String(e._id) === ref.eventId && e.photoSha256 === ref.sha256);
      if (!event?.photo) return res.status(404).json({ message: "Photograph not found" });
      const bytes = Buffer.isBuffer(event.photo) ? event.photo : Buffer.from(event.photo.value());
      res
        .set({
          "Content-Type": event.photoMime,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
        })
        .send(bytes);
    } catch (e) {
      next(e);
    }
  },
);
module.exports = router;
