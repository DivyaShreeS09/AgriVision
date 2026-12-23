const { randomUUID } = require("node:crypto");
const Farm = require("../models/Farm");
const Collection = require("../models/SatelliteCollection");
const { intelligence } = require("./intelligenceService");
const { processSatellite, completedSatelliteItems } = require("./satelliteObservations");
const { refreshLatestImage } = require("./latestImage");

const minute = 60000;
const day = 1440 * minute;
const dateOnly = (date) => date.toISOString().slice(0, 10);
const historyDays = 180;
const windowDays = 14;

function discoveryWindow(job, now) {
  if (job.historyCompleted) {
    const reference = job.catchupCursor || job.lastCatalogueAt;
    if (reference && Number.isFinite(+new Date(reference))) {
      const cursor = new Date(dateOnly(new Date(reference)) + "T00:00:00Z");
      if (job.catchupCursor || +now - +cursor > windowDays * day) {
        return {
          start_date: dateOnly(cursor),
          end_date: dateOnly(new Date(Math.min(+now, +cursor + (windowDays - 1) * day))),
        };
      }
    }
    return {
      start_date: dateOnly(new Date(+now - 13 * day)),
      end_date: dateOnly(now),
    };
  }

  const end = job.historyCursor ? new Date(job.historyCursor) : new Date(now);

  const floor = job.historyStart ? new Date(job.historyStart) : new Date(+now - (historyDays - 1) * day);

  const start = new Date(Math.max(+floor, +end - (windowDays - 1) * day));

  return {
    start_date: dateOnly(start),
    end_date: dateOnly(end),
  };
}

function advanceHistory(job, window, now) {
  if (job.historyCompleted) {
    const unfinished = window.end_date < dateOnly(now);
    return {
      fields: {
        catchupCursor: unfinished ? new Date(Date.parse(window.end_date + "T00:00:00Z") + day) : null,
        ...(unfinished ? { catchupWindows: (job.catchupWindows || 0) + 1 } : {}),
      },
      delay: unfinished ? minute : day,
    };
  }

  const floor = job.historyStart ? new Date(job.historyStart) : new Date(+now - (historyDays - 1) * day);

  const start = new Date(window.start_date + "T00:00:00Z");
  const complete = window.start_date <= dateOnly(floor);

  return {
    fields: {
      historyStart: floor,
      historyCursor: new Date(+start - day),
      historyCompleted: complete,
      ...(complete ? { monitoringSince: now } : {}),
      historicalWindows: (job.historicalWindows || 0) + 1,
    },
    delay: complete ? day : 0,
  };
}

async function collectNext(now = new Date()) {
  const token = randomUUID();
  const job = await Collection.findOneAndUpdate(
    { enabled: true, nextAt: { $lte: now }, $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }] },
    { $set: { leaseUntil: new Date(+now + 2 * minute), leaseToken: token, lastAttemptAt: now } },
    { sort: { nextAt: 1 }, returnDocument: "after" },
  ).lean();
  if (!job) return false;
  const finish = async (fields, delay = 0) => {
    await Collection.updateOne(
      { _id: job._id, leaseToken: token },
      {
        $set: { ...fields, leaseUntil: null, nextAt: new Date(+now + Math.max(minute, delay)) },
        $unset: { leaseToken: 1 },
      },
    );
  };
  try {
    const farm = await Farm.findById(job.farmId);
    if (!farm) {
      await finish({ enabled: false, pending: [], lastError: "Farm no longer exists" });
      return true;
    }
    const { validateFarm } = require("./farmAssessment");
    const locationError = validateFarm(farm);

    if (locationError) {
      await finish({
        enabled: false,
        lastError: locationError,
      });
      return true;
    }

    if (job.sensor === "sentinel-2" && job.collectionVersion !== "sentinel-2-c1-l2a") {
      await finish({
        collectionVersion: "sentinel-2-c1-l2a",
        pending: [],
        skipped: [],
        completed: 0,
        failures: 0,
        historyStart: new Date(+now - (historyDays - 1) * day),
        historyCursor: now,
        historyCompleted: false,
        historicalWindows: 0,
        totalProcessed: 0,
        monitoringSince: null,
        successfulDailyScans: [],
        lastSuccess: null,
        lastError: null,
      });
      return true;
    }

    const options = { sensor: job.sensor, max_cloud: 30 };
    if (job.pending.length) {
      const [item_id, ...pending] = job.pending;
      const [saved] = await completedSatelliteItems(job.farmId, job.sensor, [item_id]);
      if (!saved) {
        const result = await processSatellite(
          farm,
          { ...options, ...job.window, item_id },
          { requirePreview: true },
        );
        if (!result.indices) throw new Error("Scene processing did not return observation data");
      }
      const progress = pending.length ? { fields: {}, delay: 0 } : advanceHistory(job, job.window, now);

      await finish(
        {
          ...progress.fields,
          pending,
          completed: job.completed + 1,
          totalProcessed: (job.totalProcessed || 0) + 1,
          failures: 0,
          lastSuccess: new Date(),
          lastError: null,
        },
        progress.delay,
      );
    } else {
      const window = discoveryWindow(job, now);
      const data = await intelligence("/satellite/search", {
        ...options,
        ...window,
        geometry: farm.boundaries.toObject(),
      });
      if (!Array.isArray(data.observations) || data.truncated || data.observations.length > 90)
        throw new Error("Satellite catalogue unavailable or incomplete");
      const ids = [...new Set(data.observations.map((item) => item?.item_id))];
      if (ids.some((id) => typeof id !== "string" || !/^[A-Za-z0-9_.-]{1,180}$/.test(id)))
        throw new Error("Unexpected acquisition identifier");
      const saved = await completedSatelliteItems(job.farmId, job.sensor, ids);
      const skipped = job.skipped.filter((id) => ids.includes(id));
      const known = new Set([...saved, ...skipped]);
      const pending = ids.filter((id) => !known.has(id));

      const progress = pending.length ? { fields: {}, delay: 0 } : advanceHistory(job, window, now);

      const historyFields = job.historyCompleted
        ? {}
        : {
            historyStart: job.historyStart || new Date(+now - (historyDays - 1) * day),
          };

      const dailyEvidence =
        job.historyCompleted && window.end_date === dateOnly(now)
          ? {
              monitoringSince: job.monitoringSince || now,
              successfulDailyScans: [...(job.successfulDailyScans || []), now].slice(-8),
            }
          : {};
      await finish(
        {
          ...historyFields,
          ...dailyEvidence,
          ...progress.fields,
          window,
          pending,
          skipped,
          completed: 0,
          failures: 0,
          lastError: null,
          lastCatalogueAt: new Date(),
        },
        progress.delay,
      );
    }
  } catch {
    const failures = job.failures + 1;
    if (job.pending.length && failures >= 6) {
      const [itemId, ...pending] = job.pending;
      const progress = pending.length ? { fields: {}, delay: 0 } : advanceHistory(job, job.window, now);

      await finish(
        {
          ...progress.fields,
          pending,
          skipped: [...job.skipped, itemId].slice(-500),
          failures: 0,
          lastError: "Scene could not be processed after six attempts",
        },
        progress.delay,
      );
    } else {
      await finish(
        {
          failures,
          lastError: job.pending.length
            ? "Scene processing failed; retry scheduled"
            : "Discovery failed; retry scheduled",
        },
        Math.min(day, 2 ** Math.min(failures, 10) * minute),
      );
    }
  }
  return true;
}

// The archive keeps low-cloud scenes; this also checks cloudier passes for a clear view of each monitored field.
async function refreshMonitoredFields() {
  const jobs = await Collection.find({ enabled: true, historyCompleted: true })
    .select("farmId")
    .limit(200)
    .lean();
  for (const farm of await Farm.find({ _id: { $in: jobs.map((job) => job.farmId) } }))
    refreshLatestImage(farm);
}

function startSatelliteCollection() {
  let active,
    ticks = 0;
  function tick() {
    if (ticks++ % 60 === 1)
      void refreshMonitoredFields().catch(() => console.error("Newest-image refresh failed"));
    if (!active)
      active = collectNext()
        .catch(() => console.error("Satellite collection tick failed"))
        .finally(() => {
          active = null;
        });
  }
  const timer = setInterval(tick, minute);
  timer.unref();
  tick();
  return () => {
    clearInterval(timer);
    return active;
  };
}

module.exports = {
  collectNext,
  startSatelliteCollection,
  discoveryWindow,
  advanceHistory,
};
