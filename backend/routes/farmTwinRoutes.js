const Twin = require("../models/FarmTwin");
const { getTwin, enqueue } = require("../services/farmTwin");
const { eventUpdate } = require("../services/farmEvidenceEvents");
const { summarizePlan } = require("../services/farmPlanAssistant");
const { z, validate } = require("../middleware/validation");

const uuid = z.uuid();
const dispositions = {
  accepted: ["proposed"],
  dismissed: ["proposed"],
  in_progress: ["accepted"],
  completed: ["accepted", "in_progress"],
};
const publicTwin = (twin) =>
  twin
    ? {
        monitoring: twin.monitoring,
        nextRunAt: twin.nextRunAt,
        snapshot: twin.snapshot,
        staleSignals: Object.entries(twin.signals || {})
          .filter(([, signal]) => signal.status === "stale")
          .map(([kind]) => kind),
        eventDueAt: twin.monitoring ? twin.eventDueAt : undefined,
        planAlerts: twin.planAlerts,
        planAlertEmail: twin.planAlertEmail,
        timeline: twin.timeline,
        plan: twin.plan,
        history: twin.history,
        notes: twin.notes,
        outcomes: twin.outcomes || [],
        run: twin.run && {
          id: twin.run.id,
          status: twin.run.status,
          attempts: twin.run.attempts,
          startedAt: twin.run.startedAt,
          completedAt: twin.run.completedAt,
        },
      }
    : null;
const respond = (res, twin) => res.json({ success: true, data: publicTwin(twin) });

function registerFarmTwinRoutes(router) {
  const path = "/:id/twin";
  router.post(
    path + "/outcomes",
    validate(
      z
        .object({
          requestId: uuid,
          revision: z.string().regex(/^[a-f0-9]{64}$/),
          actionId: z.string().regex(/^[a-f0-9]{24}$/),
          seasonId: z.string().regex(/^[a-f0-9]{24}$/),
          eventId: z.string().regex(/^[a-f0-9]{24}$/),
          beforeObservationId: z
            .string()
            .regex(/^[a-f0-9]{24}$/)
            .optional(),
          afterObservationId: z
            .string()
            .regex(/^[a-f0-9]{24}$/)
            .optional(),
        })
        .strict()
        .refine(
          (v) => Boolean(v.beforeObservationId) === Boolean(v.afterObservationId),
          "Provide both before and after observations",
        ),
    ),
    async (req, res, next) => {
      try {
        const body = req.body,
          { requestHash } = require("../services/farmLedger"),
          digest = requestHash(body),
          twin = await Twin.findById(req.farm.id).lean();
        const existing = twin?.outcomes?.find((o) => o.requestId === body.requestId);
        if (existing)
          return existing.requestHash === digest
            ? respond(res, twin)
            : res.status(409).json({ message: "Outcome request ID already used with different evidence" });
        const action =
          twin?.plan?.revision === body.revision &&
          twin.plan.actions.find(
            (a) => a.id === body.actionId && ["accepted", "in_progress", "completed"].includes(a.status),
          );
        if (!action)
          return res
            .status(409)
            .json({ message: "Accept a current plan action before linking its actual record" });
        const season = await require("../models/FarmSeason")
            .findOne({ _id: body.seasonId, farmId: req.farm.id })
            .select("-events.photo")
            .lean(),
          event = season?.events.find((e) => String(e._id) === body.eventId);
        if (!event) return res.status(404).json({ message: "Season record not found" });
        const outcome = {
          requestId: body.requestId,
          requestHash: digest,
          planRevision: body.revision,
          actionId: body.actionId,
          seasonId: season._id,
          eventId: event._id,
          at: new Date(),
          ...require("../services/actionOutcomes").describeEvent(event, twin.plan),
        };
        if (body.beforeObservationId) {
          const model = season.plotId
            ? require("../models/PlotSatellite").Observation
            : require("../models/Observation");
          const filter = { farmId: req.farm.id, ...(season.plotId ? { plotId: season.plotId } : {}) };
          const [before, after] = await Promise.all([
            model.findOne({ ...filter, _id: body.beforeObservationId }).lean(),
            model.findOne({ ...filter, _id: body.afterObservationId }).lean(),
          ]);
          outcome.satelliteChange = require("../services/actionOutcomes").compareObservations(before, after, {
            start: new Date(event.date + "T00:00:00+05:30"),
            end: new Date(event.date + "T23:59:59.999+05:30"),
          });
        }
        const changed = await Twin.findOneAndUpdate(
          {
            _id: req.farm.id,
            "plan.revision": body.revision,
            "outcomes.requestId": { $ne: body.requestId },
            "outcomes.99": { $exists: false },
          },
          { $push: { outcomes: outcome }, $inc: { "plan.reviewVersion": 1 } },
          { returnDocument: "after", lean: true },
        );
        if (!changed)
          return res
            .status(409)
            .json({ message: "Plan changed or100outcome storage limit reached; refresh" });
        respond(res, changed);
      } catch (e) {
        next(e);
      }
    },
  );
  router.get(path, async (req, res) => {
    respond(res, await Twin.findById(req.farm.id).lean());
  });
  router.post(path + "/summary", validate(z.object({}).strict()), async (req, res) => {
    const twin = await Twin.findById(req.farm.id).select("plan").lean();
    res.json({ success: true, data: await summarizePlan(twin?.plan) });
  });
  router.post(path + "/runs", validate(z.object({ requestId: uuid }).strict()), async (req, res) => {
    const twin = await enqueue(req.farm.id, req.body.requestId);
    if (
      twin.run &&
      ["complete", "failed"].includes(twin.run.status) &&
      !twin.recentRequests.includes(req.body.requestId)
    )
      return res
        .status(429)
        .json({ success: false, message: "Wait at least one minute between assessment requests." });
    respond(res, twin);
  });
  router.put(
    path + "/monitoring",
    validate(z.object({ enabled: z.boolean() }).strict()),
    async (req, res) => {
      await getTwin(req.farm.id);
      const filter = { _id: req.farm.id, monitoring: { $ne: req.body.enabled } };
      const update = req.body.enabled
        ? { $set: { monitoring: true, nextRunAt: new Date(Date.now() + 86400000) } }
        : { $set: { monitoring: false }, $unset: { nextRunAt: 1 } };
      const twin = await Twin.findOneAndUpdate(filter, update, { returnDocument: "after", lean: true });
      respond(res, twin || (await Twin.findById(req.farm.id).lean()));
    },
  );
  router.put(
    path + "/plan-alerts",
    validate(
      z
        .object({
          enabled: z.boolean(),
          channel: z.enum(["in_app", "email"]).default("in_app"),
        })
        .strict(),
    ),
    async (req, res) => {
      await getTwin(req.farm.id);
      const { enabled, channel } = req.body;
      if (channel === "email" && enabled) {
        const twin = await Twin.findOneAndUpdate(
          { _id: req.farm.id, planAlerts: true },
          { $set: { planAlertEmail: true } },
          { returnDocument: "after", lean: true },
        );
        if (!twin)
          return res.status(409).json({ success: false, message: "Enable in-app farm plan alerts first." });
        return respond(res, twin);
      }
      const update =
        channel === "email" ? { $set: { planAlertEmail: false } } : { $set: { planAlerts: enabled } };
      if (channel === "in_app" && !enabled) {
        update.$set.planAlertEmail = false;
        update.$unset = { pendingAlert: 1 };
      }
      respond(
        res,
        await Twin.findByIdAndUpdate(req.farm.id, update, { returnDocument: "after", lean: true }),
      );
    },
  );
  router.post(
    path + "/notes",
    validate(
      z
        .object({
          id: uuid,
          kind: z.enum(["field", "irrigation", "planning"]),
          text: z.string().trim().min(1).max(500),
        })
        .strict(),
    ),
    async (req, res) => {
      await getTwin(req.farm.id);
      const note = { ...req.body, at: new Date(), source: "farm_owner" };
      const twin = await Twin.findOneAndUpdate(
        { _id: req.farm.id, "notes.id": { $ne: note.id } },
        {
          ...eventUpdate("field_note", note.id, note.at, note.at),
          $push: { notes: { $each: [note], $slice: -40 } },
        },
        { returnDocument: "after", lean: true },
      );
      respond(res, twin || (await Twin.findById(req.farm.id).lean()));
    },
  );
  router.patch(
    path + "/actions",
    validate(
      z
        .object({
          revision: z.string().regex(/^[a-f0-9]{64}$/),
          id: z.string().regex(/^[a-f0-9]{24}$/),
          status: z.enum(["accepted", "dismissed", "in_progress", "completed"]),
        })
        .strict(),
    ),
    async (req, res) => {
      const { revision, id, status } = req.body;
      const filter = { _id: req.farm.id, "plan.revision": revision };
      const twin = await Twin.findOneAndUpdate(
        {
          ...filter,
          "plan.actions": {
            $elemMatch: { id, status: { $in: dispositions[status] } },
          },
        },
        {
          $set: { "plan.actions.$.status": status, "plan.actions.$.reviewedAt": new Date() },
          $inc: { "plan.reviewVersion": 1 },
        },
        { returnDocument: "after", lean: true },
      );
      if (twin) return respond(res, twin);
      const current = await Twin.findOne({
        ...filter,
        "plan.actions": { $elemMatch: { id, status } },
      }).lean();
      if (current) return respond(res, current);
      res.status(409).json({ success: false, message: "The action or plan changed. Reload the farm plan." });
    },
  );
}

module.exports = { registerFarmTwinRoutes };
