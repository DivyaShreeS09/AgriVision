const fs = require("node:fs");
const { createHash } = require("node:crypto");
const { inside } = require("./geometry");
const { contained } = require("./farmLedger");
const normalize = (s) =>
  String(s || "")
    .normalize("NFC")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}]/gu, "");
const aliases = {
  thiruvallur: "tiruvallur",
  thiruvannamalai: "tiruvannamalai",
  kancheepuram: "kanchipuram",
  pudukottai: "pudukkottai",
  sivagangai: "sivaganga",
  tuticorin: "thoothukudi",
  nilgiris: "thenilgiris",
  kanyakumari: "kanniyakumari",
  tirupathur: "tirupattur",
  thiruppur: "tiruppur",
  thiruvarur: "tiruvarur",
  tiruchirapalli: "tiruchirappalli",
  kallakuruchi: "kallakurichi",
};
const nameKey = (s) => aliases[normalize(s)] || normalize(s);
let loaded;
function validateBundle(bundle) {
  if (typeof bundle.geojson_text === "string") {
    if (createHash("sha256").update(bundle.geojson_text).digest("hex") !== bundle.metadata?.geojson_sha256)
      throw new Error("Boundary checksum mismatch");
    bundle.geojson = JSON.parse(bundle.geojson_text);
  }
  const { metadata: m, geojson: g } = bundle;
  if (
    !m ||
    !/^https:\/\/(?:[a-z0-9-]+\.)*(?:tn\.gov\.in|tnega\.org|surveyofindia\.gov\.in)\//i.test(
      m.source_url || "",
    ) ||
    !m.version ||
    !/^\d{4}-\d{2}-\d{2}$/.test(m.effective_date || "") ||
    m.crs !== "EPSG:4326" ||
    m.reuse_authorized !== true ||
    !m.license ||
    !m.license_url ||
    !/^\d{4}-\d{2}-\d{2}/.test(m.retrieved_at || "")
  )
    throw new Error("Verified official source, version, date, CRS and exact reuse permission required");
  if (
    typeof m.version !== "string" ||
    m.version.length > 120 ||
    !require("./cropWater").validDate(m.effective_date) ||
    m.effective_date > require("./localDates").indianDate() ||
    !Number.isFinite(Date.parse(m.retrieved_at)) ||
    Date.parse(m.retrieved_at) > Date.now() + 1000
  )
    throw new Error("Boundary version is invalid, future-effective or future-retrieved");
  if (g?.type !== "FeatureCollection" || g.features?.length !== 38)
    throw new Error("Expected complete 38-district Tamil Nadu boundary export");
  if (m.topology_validation?.valid !== true || m.topology_validation?.geometry_repaired !== false)
    throw new Error("Validated unmodified polygon topology required");
  if (
    !bundle.geojson_text &&
    createHash("sha256").update(JSON.stringify(g)).digest("hex") !== m.geojson_sha256
  )
    throw new Error("Boundary checksum mismatch");
  const names = new Set(),
    codes = new Set();
  let points = 0;
  for (const feature of g.features) {
    const p = feature.properties || {};
    if (
      !p.district ||
      !/^\d+$/.test(String(p.lgd_code)) ||
      names.has(nameKey(p.district)) ||
      codes.has(String(p.lgd_code))
    )
      throw new Error("Unique district names and LGD codes required");
    names.add(nameKey(p.district));
    codes.add(String(p.lgd_code));
    if (!["Polygon", "MultiPolygon"].includes(feature.geometry?.type))
      throw new Error("Only district polygons supported");
    for (const polygon of polygons(feature))
      for (const ring of polygon) {
        if (ring.length < 4 || JSON.stringify(ring[0]) !== JSON.stringify(ring.at(-1)))
          throw new Error("Unclosed district ring");
        for (const point of ring) {
          points++;
          if (
            point.length !== 2 ||
            !point.every(Number.isFinite) ||
            point[0] < 76 ||
            point[0] > 81 ||
            point[1] < 8 ||
            point[1] > 14
          )
            throw new Error("Boundary outside Tamil Nadu coordinate envelope");
        }
      }
  }
  if (points > 1000000) throw new Error("Boundary complexity exceeds resource budget");
  return bundle;
}
function polygons(f) {
  return f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
}
function covers(poly, ring, point) {
  if (!inside(poly[0], point) || !contained(poly[0], ring)) return false;
  // Holes and any touching/intersecting hole must not be silently included.
  for (const hole of poly.slice(1)) {
    if (inside(hole, point) || ring.some((p) => inside(hole, p)) || hole.some((p) => inside(ring, p)))
      return false;
    // An edge can cross a hole even with all endpoints outside it.
    for (let i = 0; i < ring.length - 1; i++)
      for (let j = 0; j < hole.length - 1; j++) {
        const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        const [a, b, c, d] = [ring[i], ring[i + 1], hole[j], hole[j + 1]];
        if (
          Math.max(a[0], b[0]) >= Math.min(c[0], d[0]) &&
          Math.max(c[0], d[0]) >= Math.min(a[0], b[0]) &&
          Math.max(a[1], b[1]) >= Math.min(c[1], d[1]) &&
          Math.max(c[1], d[1]) >= Math.min(a[1], b[1]) &&
          cross(a, b, c) * cross(a, b, d) <= 0 &&
          cross(c, d, a) * cross(c, d, b) <= 0
        )
          return false;
      }
  }
  return true;
}
function getBundle() {
  const path = process.env.TN_DISTRICT_BOUNDARIES;
  if (!path) return null;
  const stat = fs.statSync(path);
  if (stat.size > 20000000) throw new Error("Boundary bundle exceeds20MB");
  if (loaded?.path === path && loaded.mtime === stat.mtimeMs) return loaded.bundle;
  const bundle = validateBundle(JSON.parse(fs.readFileSync(path, "utf8")));
  loaded = { path, mtime: stat.mtimeMs, bundle };
  return bundle;
}
function identify(farm, bundle = getBundle()) {
  if (!bundle)
    return {
      status: "unavailable",
      reason: "An authorized versioned official district polygon export has not been configured",
      entered_district: farm.district || null,
    };
  const point = farm.location.coordinates,
    ring = farm.boundaries.coordinates[0];
  const matches = bundle.geojson.features.filter((f) =>
    polygons(f).some((poly) => covers(poly, ring, point)),
  );
  if (matches.length !== 1)
    return {
      status: "conflict",
      reason: matches.length
        ? "Ambiguous administrative boundary"
        : "Farm crosses a district boundary, excluded hole or lies outside verified coverage",
      version: bundle.metadata.version,
    };
  const feature = matches[0],
    district = feature.properties.district;
  const entered = nameKey(farm.district),
    agrees =
      !entered ||
      [district, feature.properties.district_ta].filter(Boolean).some((label) => nameKey(label) === entered);
  return {
    status: agrees ? "verified" : "conflict",
    district,
    lgd_code: String(feature.properties.lgd_code),
    version: bundle.metadata.version,
    effective_date: bundle.metadata.effective_date,
    source: bundle.metadata.source_url,
    checksum: bundle.metadata.geojson_sha256,
    entered_district: farm.district || null,
  };
}
module.exports = { validateBundle, identify, getBundle, covers, nameKey };
