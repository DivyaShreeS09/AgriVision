const { createHash, randomUUID } = require("node:crypto");
const FarmTwin = require("../models/FarmTwin");
const Farm = require("../models/Farm");
const Notification = require("../models/Notification");
const { assessFarm } = require("./farmAssessment");
const { eventDelay, expireStoredSignals, recordSignals } = require("./farmEvidenceEvents");
const { deliverFarmPlanEmail } = require("./farmPlanEmail");
const { environmentalOutlook } = require("./environmentalOutlook");

const active = ["queued", "observing", "planning"];
const day = 86400000;
const maxAttempts = 3;
const leaseMs = 90000;
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const at = (date, ms) => new Date(+date + ms);
const select = (value, fields) =>
  Object.fromEntries(fields.filter((field) => value?.[field] != null).map((field) => [field, value[field]]));

async function getTwin(id) {
  try {
    return await FarmTwin.findOneAndUpdate(
      { _id: id },
      { $setOnInsert: { _id: id } },
      { returnDocument: "after", upsert: true, lean: true },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    return FarmTwin.findById(id).lean();
  }
}

async function enqueue(id, key, now = new Date()) {
  await getTwin(id);
  // The cooldown applies per farm across users' request IDs and background work.
  return (
    (await FarmTwin.findOneAndUpdate(
      {
        _id: id,
        recentRequests: { $ne: key },
        "run.status": { $nin: active },
        "run.startedAt": { $not: { $gt: at(now, -60000) } },
      },
      {
        $set: {
          run: { id: key, status: "queued", attempts: 0, startedAt: now, availableAt: now },
          nextRunAt: at(now, day),
        },
        $unset: { checkpoint: 1 },
        $push: { recentRequests: { $each: [key], $slice: -24 } },
      },
      { returnDocument: "after", lean: true },
    )) || FarmTwin.findById(id).lean()
  );
}

function collectEvidence(farm, result, now) {
  const kinds = {
    weather: "external_modeled_forecast",
    soil: "external_modeled_estimate",
    vegetation: "remote_sensing_estimate",
    market: "reported_market_observation",
  };
  const sourceFields = ["status", "source", "reason", "reason_code", "retrieved_at", "cache_age_seconds"];
  const evidence = Object.fromEntries(
    Object.entries(kinds).map(([key, kind]) => {
      const source = result.sources?.[key];
      return [key, { kind, status: "unavailable", ...select(source, sourceFields) }];
    }),
  );
  Object.assign(
    evidence.weather,
    select(result.sources?.weather, [
      "current",
      "forecast",
      "period_start",
      "period_end",
      "calendar_timezone",
      "rainfall_mm",
      "reference_et_mm",
      "reference_balance_mm",
    ]),
  );
  Object.assign(evidence.soil, select(result.sources?.soil, ["properties", "texture"]));
  Object.assign(evidence.vegetation, select(result.sources?.vegetation, ["latest_acquisition", "evidence"]));
  const market = result.sources?.market;
  Object.assign(
    evidence.market,
    select(market, ["report_date", "provider_retrieved_at", "age_days", "unit"]),
  );
  evidence.market.reports = (market?.comparable_groups || [])
    .slice(0, 3)
    .map((group) =>
      group
        .slice(0, 5)
        .map((row) => select(row, ["market", "district", "variety", "grade", "modal_price_per_kg"])),
    );
  const findings = (result.findings || [])
    .filter((row) => row.evidence?.source && row.evidence.timestamp)
    .slice(0, 12)
    .map((row) => select(row, ["category", "title", "explanation", "evidence"]));
  const weather = result.sources?.weather;
  if (weather?.status === "available" && weather.retrieved_at) {
    const outlook = environmentalOutlook(weather, result.crop_water);
    for (const finding of outlook.findings) {
      if (["temperature", "heavy_rain"].includes(finding.category) && finding.evidence?.source)
        findings.push({
          ...finding,
          category: "weather",
          evidence: { ...finding.evidence, timestamp: weather.retrieved_at },
        });
    }
  }
  return {
    generatedAt: now,
    assessmentStatus: result.status,
    reason: result.reason,
    evidence,
    findings,
    farm: select(farm, [
      "farmName",
      "district",
      "location",
      "boundaries",
      "cropType",
      "area",
      "areaUnit",
      "areaSource",
    ]),
    cropDevelopment: result.crop_development || null,
    lifecycle: result.lifecycle || null,
    uncertainty: result.uncertainty || null,
    fieldSensors: result.field_sensors || null,
    cropWater: {
      kind: "deterministic_estimate",
      ...select(result.crop_water, [
        "status",
        "source",
        "reason",
        "period_start",
        "period_end",
        "covered_days",
        "rainfall_minus_crop_et_mm",
        "crop_et_mm",
      ]),
    },
    yieldReference: { kind: "historical_reference", ...result.yield_model },
  };
}

function summarizeChange(before, after) {
  const view = (snapshot) => {
    const { weather, soil, vegetation, market } = snapshot?.evidence || {};
    const crop = snapshot?.cropDevelopment,
      water = snapshot?.cropWater,
      rain = snapshot?.rainfall;
    const note = snapshot?.fieldNotes?.[0];
    return {
      weather: {
        value: weather?.rainfall_mm,
        status: weather?.status,
        source: weather?.source,
        at: weather?.retrieved_at,
        unit: "mm",
      },
      rainfall: { value: rain?.percentile, source: rain?.source, at: rain?.end, unit: "percentile" },
      soil: {
        status: soil?.status,
        value: soil?.texture?.class,
        source: soil?.source,
        at: soil?.retrieved_at,
      },
      vegetation: {
        status: vegetation?.status,
        value: vegetation?.latest_acquisition,
        source: vegetation?.source,
        at: vegetation?.latest_acquisition,
      },
      market: {
        status: market?.status,
        value: market?.report_date,
        source: market?.source,
        at: market?.report_date,
      },
      water: {
        status: water?.status,
        value: water?.rainfall_minus_crop_et_mm,
        source: water?.source,
        at: water?.period_start,
        unit: "mm",
      },
      crop: {
        value: crop?.stage,
        source: crop?.planting_date ? "Farmer-confirmed planting profile" : null,
        at: crop?.profile_updated_at,
      },
      note: {
        value: note?.kind,
        source:
          note?.kind === "planning"
            ? "Farmer-saved educational scenario"
            : note
              ? "Farmer-entered field note"
              : null,
        at: note?.at,
      },
    };
  };
  const prior = view(before);
  return Object.entries(view(after))
    .filter(
      ([key, entry]) =>
        entry.value !== prior[key].value ||
        entry.status !== prior[key].status ||
        (key === "note" && String(entry.at ?? "") !== String(prior[key].at ?? "")),
    )
    .map(([kind, to]) => ({ kind, from: prior[kind], to }));
}

const actionKinds = {
  water: { priority: 1, timing: "next_field_visit" },
  vegetation: { priority: 1, timing: "next_field_visit" },
  rainfall: { priority: 2, timing: "next_field_visit" },
  weather: { priority: 1, timing: "next_field_visit" },
  crop: { priority: 2, timing: "next_field_visit" },
  soil: { priority: 2, timing: "before_inputs" },
  market: { priority: 3, timing: "before_sale" },
};
function buildPlan(snapshot) {
  const findings = [...snapshot.findings];
  const latestFieldNote = snapshot.fieldNotes?.find((note) => note.kind === "field");
  if (latestFieldNote)
    findings.push({
      category: "crop",
      title: "Field note awaiting review",
      explanation: "Revisit the recorded field condition and update the note if the situation changes.",
      evidence: {
        source: "Farmer-entered field note",
        timestamp: latestFieldNote.at,
        noteId: latestFieldNote.id,
      },
    });
  const scenario = snapshot.fieldNotes?.find((note) => note.kind === "planning");
  if (scenario)
    findings.push({
      category: "market",
      title: "Review the saved farm budget scenario",
      explanation:
        "Confirm entered costs, sale quantity and price assumptions before making a marketing decision.",
      evidence: { source: "Farmer-saved educational scenario", timestamp: scenario.at, noteId: scenario.id },
    });
  const rainfall = snapshot.rainfall;
  if (rainfall?.differenceMm < 0 && Date.parse(snapshot.generatedAt) - Date.parse(rainfall.end) <= 62 * day)
    findings.push({
      category: "rainfall",
      title: "Recent modeled rainfall was below the historical median",
      explanation:
        "Check field moisture and recent irrigation records. The regional rainfall comparison does not measure soil moisture or classify drought.",
      evidence: {
        source: rainfall.source,
        timestamp: rainfall.end,
        start: rainfall.start,
        percentile: rainfall.percentile,
        difference_mm: rainfall.differenceMm,
        calendar_timezone: rainfall.calendarTimezone,
      },
    });
  return findings
    .filter((finding) => Object.hasOwn(actionKinds, finding.category))
    .map((finding) => {
      const { timestamp, provider_retrieved_at, ...values } = finding.evidence;
      // A new retrieval alone does not reset the farmer's review. Changing observed values,
      // dates in a forecast window, crop stage or a market reporting day does.
      const observedDate = ["vegetation", "market", "rainfall"].includes(finding.category) ? timestamp : null;
      return {
        id: digest([finding.category, finding.title, values, observedDate]).slice(0, 24),
        category: finding.category,
        title: finding.title,
        suggestion: finding.explanation,
        evidence: finding.evidence,
        ...actionKinds[finding.category],
        status: "proposed",
      };
    })
    .sort((a, b) => a.priority - b.priority);
}

async function processNext({ clock = () => new Date(), assess = assessFarm } = {}) {
  const now = clock();
  await deliverPlanAlert(now);
  await expireStoredSignals(now);
  await FarmTwin.updateMany(
    {
      "run.status": { $in: active },
      "run.attempts": { $gte: maxAttempts },
      "run.availableAt": { $lte: now },
    },
    { $set: { "run.status": "failed" }, $unset: { checkpoint: 1, "run.lease": 1 } },
  );
  const lease = randomUUID();
  let twin = await FarmTwin.findOneAndUpdate(
    { "run.status": { $in: active }, "run.availableAt": { $lte: now }, "run.attempts": { $lt: maxAttempts } },
    {
      $set: { "run.lease": lease, "run.availableAt": at(now, leaseMs) },
      $inc: { "run.attempts": 1 },
    },
    { sort: { "run.availableAt": 1 }, returnDocument: "after", lean: true },
  );
  if (!twin) {
    const dueEvent = {
      eventDueAt: { $lte: now },
      "run.startedAt": { $not: { $gt: at(now, -eventDelay) } },
      $expr: {
        $gt: [
          "$evidenceVersion",
          {
            $max: [
              { $ifNull: ["$processedEvidenceVersion", 0] },
              { $cond: [{ $eq: ["$run.status", "failed"] }, { $ifNull: ["$run.evidenceVersion", 0] }, 0] },
            ],
          },
        ],
      },
    };
    twin = await FarmTwin.findOneAndUpdate(
      { monitoring: true, "run.status": { $nin: active }, $or: [{ nextRunAt: { $lte: now } }, dueEvent] },
      {
        $set: {
          run: {
            id: randomUUID(),
            status: "queued",
            attempts: 1,
            lease,
            startedAt: now,
            availableAt: at(now, leaseMs),
          },
          nextRunAt: at(now, day),
        },
        $unset: { checkpoint: 1 },
      },
      { sort: { nextRunAt: 1 }, returnDocument: "after", lean: true },
    );
  }
  if (!twin) return false;
  const owned = { _id: twin._id, "run.lease": lease };
  const version = twin.run.evidenceVersion ?? twin.evidenceVersion ?? 0;
  let step = "observe";
  try {
    let snapshot = twin.checkpoint;
    if (!snapshot || +clock() - Date.parse(snapshot.generatedAt) > leaseMs) {
      await FarmTwin.updateOne(owned, {
        $set: { "run.status": "observing", "run.evidenceVersion": version },
      });
      const farm = await Farm.findById(twin._id);
      if (!farm) throw new Error("Farm no longer exists");
      snapshot = collectEvidence(farm, await assess(farm), clock());
      snapshot.rainfall = twin.rainfall || null;
      snapshot.fieldNotes = (twin.notes || [])
        .filter((note) => +new Date(note.at) >= +clock() - 7 * day)
        .reverse()
        .slice(0, 10);
      const saved = await FarmTwin.updateOne(owned, {
        $set: { checkpoint: snapshot, "run.status": "planning" },
      });
      if (!saved.matchedCount) return true;
    }
    step = "plan";
    const actions = buildPlan(snapshot);
    const fingerprint = digest(actions.map((action) => action.id));
    const changed = fingerprint !== twin.plan?.fingerprint;
    const revision = changed ? digest([twin.run.id, fingerprint]) : twin.plan.revision;
    const set = {
      snapshot,
      processedEvidenceVersion: version,
      "run.status": "complete",
      "run.completedAt": clock(),
    };
    const push = {
      timeline: {
        $each: [
          {
            at: snapshot.generatedAt,
            assessmentStatus: snapshot.assessmentStatus,
            sources: Object.fromEntries(
              Object.entries(snapshot.evidence).map(([key, evidence]) => [key, evidence.status]),
            ),
            cropStage: snapshot.cropDevelopment?.stage || null,
            revision,
            evidenceVersion: version,
            rainfall: snapshot.rainfall && {
              end: snapshot.rainfall.end,
              percentile: snapshot.rainfall.percentile,
            },
            changes: summarizeChange(twin.snapshot, snapshot),
            changed,
          },
        ],
        $slice: -20,
      },
    };
    if (changed) {
      set.plan = { revision, fingerprint, publishedAt: clock(), actions };
      if (twin.plan) {
        const history = (twin.history || [])
          .slice()
          .reverse()
          .flatMap((plan) => plan.actions);
        set.plan.actions = actions.map((action) => {
          const previous =
            twin.plan.actions.find((row) => row.id === action.id) ||
            history.find((row) => row.id === action.id && ["completed", "dismissed"].includes(row.status));
          return previous ? { ...action, status: previous.status, reviewedAt: previous.reviewedAt } : action;
        });
        const nextIds = new Set(actions.map((action) => action.id));
        const archived = {
          ...twin.plan,
          actions: twin.plan.actions.map((action) =>
            nextIds.has(action.id) || ["completed", "dismissed"].includes(action.status)
              ? action
              : {
                  ...action,
                  endedAt: clock(),
                  outcome: actions.some((next) => next.category === action.category)
                    ? "superseded"
                    : "no_longer_applicable",
                },
          ),
        };
        push.history = { $each: [archived], $slice: -10 };
        const needsReview =
          set.plan.actions.some(
            (action) =>
              action.status === "proposed" &&
              !twin.plan.actions.some((previous) => previous.id === action.id),
          ) || archived.actions.some((action) => action.outcome);
        if (needsReview && !twin.pendingAlert && !(+twin.lastPlanAlertAt > +now - 6 * 60 * 60 * 1000)) {
          const check = set.plan.actions.find(
            (action) =>
              action.status === "proposed" &&
              !twin.plan.actions.some((previous) => previous.id === action.id),
          );
          const detail = check && {
            title: check.title,
            suggestion: check.suggestion,
            evidence: select(check.evidence, ["source", "timestamp"]),
          };
          set.pendingAlert = {
            id: revision.slice(0, 24),
            dueAt: clock(),
            attempts: 0,
            severity: actions.some((action) => action.priority === 1) ? "attention" : "information",
            emailEligible: twin.planAlertEmail === true,
            detail,
          };
        }
      }
    }
    // Compare the plan and review revision so a simultaneous owner decision cannot be lost.
    const filter = { ...owned, "plan.reviewVersion": twin.plan?.reviewVersion ?? null };
    if (set.pendingAlert && !twin.planAlerts) delete set.pendingAlert;
    if (set.pendingAlert) filter.planAlerts = true;
    const updated = await FarmTwin.updateOne(filter, {
      $set: set,
      $push: push,
      $unset: { checkpoint: 1, "run.lease": 1 },
    });
    if (!updated.matchedCount) {
      await FarmTwin.updateOne(owned, { $set: { "run.availableAt": clock() }, $unset: { "run.lease": 1 } });
    } else {
      await FarmTwin.updateOne({ _id: twin._id, evidenceVersion: version }, { $unset: { eventDueAt: 1 } });
      const market = snapshot.evidence.market;
      await recordSignals(
        twin._id,
        {
          weather: snapshot.evidence.weather,
          cropWater: snapshot.cropWater,
          market: { ...market, comparable_groups: market?.reports },
        },
        clock(),
        { enqueue: false },
      );
    }
  } catch (error) {
    console.warn("Farm assessment step failed:", step, error.name);
    const exhausted = twin.run.attempts >= maxAttempts;
    await FarmTwin.updateOne(owned, {
      $set: {
        "run.status": exhausted ? "failed" : "queued",
        "run.failedStep": step,
        "run.availableAt": at(clock(), twin.run.attempts * 15000),
      },
      $unset: { "run.lease": 1 },
    });
  }
  return true;
}

async function deliverPlanAlert(now) {
  await FarmTwin.updateMany(
    { "pendingAlert.dueAt": { $lte: now }, "pendingAlert.attempts": { $gte: maxAttempts } },
    { $unset: { pendingAlert: 1 } },
  );
  const twin = await FarmTwin.findOneAndUpdate(
    { planAlerts: true, "pendingAlert.dueAt": { $lte: now }, "pendingAlert.attempts": { $lt: maxAttempts } },
    {
      $set: { "pendingAlert.dueAt": at(now, leaseMs) },
      $inc: { "pendingAlert.attempts": 1 },
    },
    { returnDocument: "after", sort: { "pendingAlert.dueAt": 1 }, lean: true },
  );
  if (!twin) return;
  const alert = twin.pendingAlert;
  const filter = { _id: twin._id, "pendingAlert.id": alert.id, "pendingAlert.attempts": alert.attempts };
  try {
    const farm = await Farm.findById(twin._id).select("farmerId farmName").lean();
    if (farm && (await FarmTwin.exists({ ...filter, planAlerts: true }))) {
      const link = "/monitoring?farm=" + twin._id;
      await Notification.updateOne(
        { _id: alert.id },
        {
          $setOnInsert: {
            recipient: farm.farmerId,
            type: "FARM_PLAN_CHANGED",
            title: "Farm plan updated",
            message: "Open the farm plan to review the evidence and changed checks.",
            severity: alert.severity,
            link,
            createdAt: now,
          },
        },
        { upsert: true, timestamps: false },
      ).catch((error) => {
        if (error.code !== 11000) throw error;
      });
      await deliverFarmPlanEmail(filter, farm, alert, link);
    }
    await FarmTwin.updateOne(filter, { $unset: { pendingAlert: 1 }, $set: { lastPlanAlertAt: now } });
  } catch {
    await FarmTwin.updateOne(
      filter,
      alert.attempts >= maxAttempts
        ? { $unset: { pendingAlert: 1 } }
        : { $set: { "pendingAlert.dueAt": at(now, leaseMs) } },
    );
  }
}

function startFarmTwinWorker() {
  let work;
  const tick = () => {
    if (work) return;
    work = processNext()
      .catch(() => console.error("Farm assessment worker could not update its checkpoint"))
      .finally(() => {
        work = undefined;
      });
  };
  const timer = setInterval(tick, 5000);
  timer.unref();
  return async () => {
    clearInterval(timer);
    await work;
  };
}

module.exports = { getTwin, enqueue, processNext, startFarmTwinWorker, collectEvidence, buildPlan };
