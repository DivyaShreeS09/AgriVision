const { createHash } = require("node:crypto");
const { sources } = require("./agriculturalSources");
const Model = require("../models/DatasetIngestion");
function normalizeManifest(sourceId, manifest, bytes) {
  if (!sources.some((s) => s.id === sourceId)) throw new Error("Unknown agricultural source");
  const digest = createHash("sha256").update(bytes).digest("hex");
  const expected = manifest.normalized_sha256 || manifest.cells_sha256;
  if (expected !== digest) throw new Error("Exact normalized artifact checksum required");
  const url = new URL(manifest.source_url || manifest.catalogue || "");
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    [...url.searchParams.keys()].some((key) => /key|token|secret|password/i.test(key))
  )
    throw new Error("Public credential-free provenance URL required");
  const count = manifest.usable_rows ?? manifest.record_count ?? manifest.deduplicated_cells;
  if (!Number.isSafeInteger(count) || count < 0)
    throw new Error("Explicit validated/review record count required");
  // Do not infer scientific validation or rights from successful importing.
  return {
    sourceId,
    artifactSha256: digest,
    normalizedSha256: digest,
    sourceUrl: url.href,
    license: String(manifest.license || "Unverified").slice(0, 500),
    permissionStatus: manifest.permission_status === "authorized" ? "authorized" : "unverified",
    version: String(manifest.source_version || manifest.version || digest.slice(0, 12)).slice(0, 120),
    observationYears: (manifest.years || []).filter(Number.isInteger).slice(0, 200),
    coverage: (manifest.districts || [])
      .map(String)
      .map((s) => s.slice(0, 100))
      .slice(0, 1000),
    units: Object.fromEntries(
      Object.entries(manifest.source_units || {})
        .slice(0, 16)
        .map(([k, v]) => [k.slice(0, 80), String(v).slice(0, 160)]),
    ),
    recordCount: count,
    recordKind: manifest.cells_sha256 ? "extracted_cells" : "normalized_rows",
    validationState: "review_only",
    checkpoint: { status: "registered", last_completed_sha256: digest },
    ...(Number.isFinite(Date.parse(manifest.retrieved_at))
      ? { retrievedAt: new Date(manifest.retrieved_at) }
      : {}),
  };
}
async function registerManifest(sourceId, manifest, bytes) {
  const data = normalizeManifest(sourceId, manifest, bytes);
  await Model.init();
  try {
    return await Model.findOneAndUpdate(
      { sourceId, artifactSha256: data.artifactSha256 },
      { $setOnInsert: data },
      { upsert: true, returnDocument: "after", lean: true },
    );
  } catch (e) {
    if (e.code !== 11000) throw e;
    return Model.findOne({ sourceId, artifactSha256: data.artifactSha256 }).lean();
  }
}
module.exports = { normalizeManifest, registerManifest };
