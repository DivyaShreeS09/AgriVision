const { createHash } = require("node:crypto");
const mongoose = require("mongoose");
const Snapshot = require("../models/ProviderSnapshot");
const { sourceFor } = require("./agriculturalSources");
const { requestHash } = require("./farmLedger");
const { indianDate } = require("./localDates");
const inFlight = new Map();
async function recordSourceState(source, code = null) {
  const now = new Date();
  await Snapshot.updateOne(
    { _id: "source:" + source.id },
    {
      $set: {
        sourceId: source.id,
        kind: "source_state",
        payload: {},
        bytes: 0,
        retainUntil: new Date(+now + 7 * 86400000),
        ...(code ? { failureCode: code, lastFailureAt: now } : { failureCode: null, lastSuccessAt: now }),
      },
    },
    { upsert: true },
  ).catch(() => {});
}
function savedFallback(row, reasonCode, now = new Date()) {
  if (
    !row ||
    +new Date(row.retainUntil) <= +now ||
    !["provider_timeout", "provider_connection", "provider_rate_limited", "provider_http_error"].includes(
      reasonCode,
    )
  )
    return null;
  return {
    ...decorate(row, true, now),
    status: "partial",
    cache_stale: true,
    reason_code: reasonCode,
    provider_issue: reasonCode,
    reason:
      "Live provider unavailable. Saved dated evidence is shown for reference; it must not drive current field findings.",
  };
}
function decorate(row, hit, now = new Date()) {
  const data = structuredClone(row.payload);
  // Preserve original provider retrieval, observation and forecast timestamps.
  data.cache_hit = hit || Boolean(data.cache_hit);
  data.cache_age_seconds = Math.max(
    0,
    Math.floor((+now - +new Date(data.retrieved_at || data.provider_retrieved_at || row.retrievedAt)) / 1000),
  );
  data.persistence = {
    source_id: row.sourceId,
    request_hash: row.requestHash,
    checksum: row.checksum,
    saved_at: row.updatedAt || row.lastSuccessAt,
    expires_at: row.expiresAt,
    cache_hit: hit,
  };
  return data;
}
async function persistentRequest(path, body, fetcher) {
  const source = sourceFor(path);
  if (!source || mongoose.connection.readyState !== 1) return fetcher(path, body);
  // Indian date partitions prevent yesterday's forecast becoming today's evidence.
  // Soil maps and long-term averages have no day, so they are not fetched again every morning.
  const hash = requestHash({
    path,
    body: body || null,
    ...(source.undated ? {} : { calendar: indianDate(new Date()) }),
  });
  if (inFlight.has(hash)) return inFlight.get(hash);
  if (inFlight.size >= 32)
    return {
      status: "unavailable",
      reason_code: "service_capacity",
      reason: "Local provider request capacity reached. Retry shortly.",
      source: source.publisher,
      source_url: source.url,
    };
  const operation = (async () => {
    let row;
    try {
      row = await Snapshot.findById(hash).select("+payload").lean();
    } catch {
      return fetcher(path, body);
    }
    const now = new Date();
    if (row && +row.expiresAt > +now) return decorate(row, true, now);
    let result;
    try {
      result = await fetcher(path, body);
    } catch (error) {
      await recordSourceState(
        source,
        error.name === "TimeoutError" ? "provider_timeout" : "provider_connection",
      );
      await Snapshot.updateOne(
        { _id: hash },
        {
          $set: {
            failureCode: error.name === "TimeoutError" ? "provider_timeout" : "provider_connection",
            lastFailureAt: new Date(),
          },
        },
      ).catch(() => {});
      const fallback =
        ["TimeoutError", "TypeError"].includes(error.name) &&
        savedFallback(row, error.name === "TimeoutError" ? "provider_timeout" : "provider_connection");
      if (fallback) return fallback;
      throw error;
    }
    if (result.status !== "available") {
      await recordSourceState(source, result.reason_code || "provider_unavailable");
      if (row)
        await Snapshot.updateOne(
          { _id: hash },
          { $set: { failureCode: result.reason_code || "provider_unavailable", lastFailureAt: new Date() } },
        ).catch(() => {});
      return savedFallback(row, result.reason_code) || result;
    }
    void recordSourceState(source, result.primary_issue);
    const serialized = JSON.stringify(result),
      bytes = Buffer.byteLength(serialized);
    if (bytes > 524288) return result;
    const retrieved = new Date(result.retrieved_at || result.provider_retrieved_at || now);
    if (!Number.isFinite(+retrieved) || +retrieved > +now + 1000) return result;
    const document = {
      sourceId: source.id,
      requestHash: hash,
      payload: result,
      bytes,
      checksum: createHash("sha256").update(serialized).digest("hex"),
      retrievedAt: retrieved,
      expiresAt: new Date(Math.min(+now + source.ttl * 1000, +retrieved + source.ttl * 1000)),
      retainUntil: new Date(+now + source.retention * 1000),
      lastSuccessAt: now,
      checkpoint: { status: "complete", observed_period: result.period_kind || null },
      failureCode: null,
    };
    try {
      // Unique slots enforce a cross-process ceiling:128*512KiB=64MiB payload.
      void Snapshot.deleteMany({ retainUntil: { $lt: now } }).catch(() => {});
      if (row?.slot) document.slot = row.slot;
      else {
        const used = new Set(
          (
            await Snapshot.find({ kind: { $ne: "source_state" } })
              .select("slot")
              .limit(128)
              .lean()
          ).map((r) => r.slot),
        );
        let slot = 1;
        while (used.has(slot) && slot <= 128) slot++;
        if (slot > 128) {
          const oldest = await Snapshot.findOne({ kind: { $ne: "source_state" } })
            .sort({ updatedAt: 1 })
            .select("_id slot")
            .lean();
          if (!oldest) return result;
          await Snapshot.deleteOne({ _id: oldest._id });
          slot = oldest.slot;
        }
        document.slot = slot;
      }
      await Snapshot.updateOne({ _id: hash }, { $set: document }, { upsert: true });
    } catch {
      return result;
    }
    return decorate(document, false, now);
  })();
  inFlight.set(hash, operation);
  try {
    return await operation;
  } finally {
    inFlight.delete(hash);
  }
}
module.exports = { persistentRequest, decorate };
