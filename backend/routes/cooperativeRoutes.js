const router = require("express").Router(),
  Lot = require("../models/CooperativeLot"),
  Room = require("../models/ActionRoom"),
  Listing = require("../models/CropListing");
const { protect, authorize } = require("../middleware/authMiddleware"),
  { z, validate } = require("../middleware/validation"),
  { requestHash } = require("../services/farmLedger");
const id = z.string().regex(/^[a-f0-9]{24}$/i),
  uuid = z.uuid(),
  label = z.string().trim().min(1).max(120);
const member = (user) => ({ $or: [{ createdBy: user }, { participants: user }] });
const inspection = (value) => (value ? { condition: value.condition, at: value.at } : null);
async function view(lot, user) {
  const room = await Room.findById(lot.roomId).select("createdBy participants").lean();
  const members = new Set([room?.createdBy, ...(room?.participants || [])].filter(Boolean).map(String));
  const sharing = (l) => l.status === "accepted" && members.has(l.sellerId) && members.has(l.buyerId);
  const ids = lot.links.map((l) => l.listingId),
    orderIds = lot.links.map((l) => new (require("mongoose").Types.ObjectId)(l.orderId));
  const sources = ids.length
    ? await Listing.aggregate([
        { $match: { _id: { $in: ids.map((s) => new (require("mongoose").Types.ObjectId)(s)) } } },
        {
          $project: {
            cropName: 1,
            qualityGrade: 1,
            orders: {
              $filter: {
                input: { $ifNull: ["$orders", []] },
                as: "order",
                cond: { $in: ["$$order._id", orderIds] },
              },
            },
          },
        },
      ])
    : [];
  const links = lot.links
    .filter((l) => sharing(l) || [l.sellerId, l.buyerId].includes(user))
    .map((l) => {
      const listing = sources.find((s) => String(s._id) === l.listingId),
        order = listing?.orders.find((o) => String(o._id) === l.orderId);
      return {
        id: l.id,
        status: l.status,
        sharingActive: sharing(l),
        canAccept: l.buyerId === user && l.status === "pending",
        canRevoke: [l.sellerId, l.buyerId].includes(user),
        listingId: l.listingId,
        orderId: l.orderId,
        crop: listing?.cropName || lot.crop,
        grade: listing?.qualityGrade || null,
        quantityKg: order?.quantityKg || 0,
        orderStatus: order?.status || "unavailable",
        consentHistory: l.events || [],
        orderEvents: (order?.events || []).map((e) => ({
          status: e.status,
          at: e.at,
          inventoryDeltaKg: e.inventoryDeltaKg,
        })),
        sellerInspection: inspection(order?.sellerInspection),
        buyerInspection: inspection(order?.buyerInspection),
      };
    });
  return {
    ...lot,
    orderRefs: undefined,
    createdBy: undefined,
    links,
    canOrganize: String(lot.createdBy) === user,
    totalKg: links
      .filter((l) => l.sharingActive && ["reserved", "dispatched", "received"].includes(l.orderStatus))
      .reduce((n, l) => n + l.quantityKg, 0),
    events: lot.events
      .filter((e) => !e.privateFor || e.privateFor.includes(user))
      .map(({ privateFor, ...e }) => e),
    limitations: [
      "Educational simulated lot planning; no real trade, payment or carrier tracking",
      "Original order stock and inspections remain authoritative",
      "Only mutually consented contributions enter totals; cancelled orders are excluded",
      "Trace access requires authenticated Action Room membership",
    ],
  };
}
router.use(protect, authorize("farmer", "trader"));
router.get("/", validate(z.object({ roomId: id }).strict(), "query"), async (req, res, next) => {
  try {
    if (!(await Room.exists({ _id: req.query.roomId, ...member(req.user.id) })))
      return res.status(404).json({ message: "Action Room not found" });
    const lots = await Lot.find({ roomId: req.query.roomId }).sort({ updatedAt: -1 }).limit(10).lean();
    res.json({ success: true, data: await Promise.all(lots.map((l) => view(l, req.user.id))) });
  } catch (e) {
    next(e);
  }
});
router.post(
  "/",
  validate(z.object({ requestId: uuid, roomId: id, name: label, crop: label }).strict()),
  async (req, res, next) => {
    try {
      if (!(await Room.exists({ _id: req.body.roomId, status: "open", ...member(req.user.id) })))
        return res.status(404).json({ message: "Open Action Room not found" });
      const existing = await Lot.findOne({ createdBy: req.user.id, requestId: req.body.requestId }).lean(),
        digest = requestHash(req.body);
      if (existing)
        return existing.requestHash === digest
          ? res.json({ success: true, data: await view(existing, req.user.id) })
          : res.status(409).json({ message: "Lot request ID already used" });
      const slots = new Set(
        (await Lot.find({ roomId: req.body.roomId }).select("slot").lean()).map((l) => l.slot),
      );
      let slot = 1;
      while (slots.has(slot) && slot <= 10) slot++;
      if (slot > 10) return res.status(409).json({ message: "Room lot limit reached" });
      await Lot.init();
      const data = await Lot.create({
        ...req.body,
        slot,
        createdBy: req.user.id,
        requestHash: digest,
        events: [{ id: req.body.requestId, kind: "created", at: new Date() }],
      });
      res.status(201).json({ success: true, data: await view(data.toObject(), req.user.id) });
    } catch (e) {
      if (e.code === 11000) return res.status(409).json({ message: "Lot changed; retry" });
      next(e);
    }
  },
);
router.use("/:lotId", async (req, res, next) => {
  try {
    if (!id.safeParse(req.params.lotId).success)
      return res.status(400).json({ message: "Invalid lot identifier" });
    req.lot = await Lot.findById(req.params.lotId).lean();
    if (!req.lot || !(await Room.exists({ _id: req.lot.roomId, ...member(req.user.id) })))
      return res.status(404).json({ message: "Lot not found" });
    next();
  } catch (e) {
    next(e);
  }
});
router.get("/:lotId", async (req, res, next) => {
  try {
    res.json({ success: true, data: await view(req.lot, req.user.id) });
  } catch (e) {
    next(e);
  }
});
router.post(
  "/:lotId/links",
  validate(z.object({ requestId: uuid, listingId: id, orderId: id, consent: z.literal(true) }).strict()),
  async (req, res, next) => {
    try {
      const lot = req.lot,
        body = req.body,
        existing = lot.links.find((l) => l.id === body.requestId);
      if (existing)
        return existing.listingId === body.listingId && existing.orderId === body.orderId
          ? res.json({ success: true, data: await view(lot, req.user.id) })
          : res.status(409).json({ message: "Contribution ID already used" });
      const listing = await Listing.findOne({
          _id: body.listingId,
          farmerId: req.user.id,
          "orders._id": body.orderId,
        })
          .select("+orders")
          .lean(),
        order = listing?.orders.find((o) => String(o._id) === body.orderId);
      if (!order || order.status === "cancelled")
        return res.status(404).json({ message: "Owned uncancelled order not found" });
      if (
        require("../services/cropWater").normalizeCrop(listing.cropName) !==
        require("../services/cropWater").normalizeCrop(lot.crop)
      )
        return res.status(422).json({ message: "Contribution crop must match the lot" });
      const buyer = String(order.buyerId);
      if (!(await Room.exists({ _id: lot.roomId, status: "open", ...member(buyer) })))
        return res
          .status(422)
          .json({ message: "Both trade parties must belong to this room; buyer must separately consent" });
      const key = body.listingId + ":" + body.orderId,
        link = {
          id: body.requestId,
          listingId: body.listingId,
          orderId: body.orderId,
          sellerId: req.user.id,
          buyerId: buyer,
          status: "pending",
          proposedAt: new Date(),
          events: [{ status: "seller_proposal", at: new Date() }],
        };
      const data = await Lot.findOneAndUpdate(
        {
          _id: lot._id,
          status: "open",
          orderRefs: { $ne: key },
          "links.29": { $exists: false },
          "events.199": { $exists: false },
        },
        {
          $addToSet: { orderRefs: key },
          $push: {
            links: link,
            events: {
              id: body.requestId,
              kind: "contribution_proposed",
              at: new Date(),
              privateFor: [req.user.id, buyer],
            },
          },
          $inc: { revision: 1 },
        },
        { returnDocument: "after", lean: true },
      );
      if (!data) return res.status(409).json({ message: "Lot changed or contribution limit reached" });
      res.status(201).json({ success: true, data: await view(data, req.user.id) });
    } catch (e) {
      if (e.code === 11000)
        return res.status(409).json({ message: "This order is already assigned to another lot" });
      next(e);
    }
  },
);
router.post("/:lotId/links/:linkId/:operation", async (req, res, next) => {
  try {
    const lot = req.lot,
      link = lot.links.find((l) => l.id === req.params.linkId),
      op = req.params.operation;
    if (!link || !["accept", "revoke"].includes(op))
      return res.status(404).json({ message: "Contribution not found" });
    if (
      (op === "accept" && link.buyerId !== req.user.id) ||
      (op === "revoke" && ![link.sellerId, link.buyerId].includes(req.user.id))
    )
      return res.status(403).json({ message: "Trade party consent required" });
    const status = op === "accept" ? "accepted" : "revoked";
    if (link.status === status) return res.json({ success: true, data: await view(lot, req.user.id) });
    const data = await Lot.findOneAndUpdate(
      {
        _id: lot._id,
        ...(op === "accept" ? { status: "open" } : {}),
        links: {
          $elemMatch: {
            id: link.id,
            status: { $in: op === "accept" ? ["pending"] : ["pending", "accepted"] },
          },
        },
      },
      {
        $set: { "links.$.status": status, "links.$.consentAt": new Date() },
        $push: {
          "links.$.events": { status: op === "accept" ? "buyer_consent" : "consent_revoked", at: new Date() },
        },
        $inc: { revision: 1 },
      },
      { returnDocument: "after", lean: true },
    );
    if (!data) return res.status(409).json({ message: "Contribution changed" });
    res.json({ success: true, data: await view(data, req.user.id) });
  } catch (e) {
    next(e);
  }
});
router.put(
  "/:lotId/transport",
  validate(
    z
      .object({
        revision: z.number().int().nonnegative(),
        scheduledAt: z.iso.datetime({ offset: true }),
        fromDistrict: label,
        toDistrict: label,
        vehicleReference: z.string().trim().max(60).default(""),
        notes: z.string().trim().max(500).default(""),
      })
      .strict(),
  ),
  async (req, res, next) => {
    try {
      if (String(req.lot.createdBy) !== req.user.id)
        return res.status(403).json({ message: "Only the lot organizer edits transport plans" });
      const { revision, ...transport } = req.body,
        data = await Lot.findOneAndUpdate(
          { _id: req.lot._id, status: "open", revision, "events.199": { $exists: false } },
          {
            $set: {
              transport: { ...transport, basis: "user_entered_simulated_plan", updatedAt: new Date() },
            },
            $inc: { revision: 1 },
            $push: {
              events: { id: require("crypto").randomUUID(), kind: "transport_plan_updated", at: new Date() },
            },
          },
          { returnDocument: "after", lean: true },
        );
      if (!data) return res.status(409).json({ message: "Lot changed; refresh" });
      res.json({ success: true, data: await view(data, req.user.id) });
    } catch (e) {
      next(e);
    }
  },
);
module.exports = router;
