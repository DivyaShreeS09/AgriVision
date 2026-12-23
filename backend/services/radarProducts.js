const { z } = require("zod");
const Twin = require("../models/FarmTwin");
const { requestHash } = require("./farmLedger");
const { intelligence } = require("./intelligenceService");
const METHOD = "sentinel1-rtc-staged-gamma0-v1",
  GRD_METHOD = "sentinel1-grd-gamma0-hc-v1";
const methodFor = (item) => (/^S1[A-D]_IW_GRDH_1SDV_[0-9A-FT_]+$/.test(item) ? GRD_METHOD : METHOD);
const names = ["VV_DB", "VH_DB", "VV_VH_DB"];
const statistic = z.object({
  mean: z.number(),
  median: z.number(),
  min: z.number(),
  max: z.number(),
  unit: z.literal("dB"),
});
const resultSchema = z.object({
  status: z.literal("available"),
  method: z.enum([METHOD, GRD_METHOD]),
  item_id: z.string().max(180),
  acquired_at: z.iso.datetime({ offset: true }),
  processed_at: z.iso.datetime({ offset: true }),
  source: z.string().max(200),
  source_url: z.url().refine((url) => url.startsWith("https://") && !url.includes("?")),
  license: z.string().max(500),
  authorization_reference: z.string().max(500),
  controlled_fixture: z.boolean(),
  source_checksums: z.object({
    vv: z.string().regex(/^[a-f0-9]{64}$/),
    vh: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  speckle_standard_error_db: z.number().positive().optional(),
  noise_floor_db: z.record(z.enum(["VV_DB", "VH_DB"]), z.number()).optional(),
  incidence_angle_deg: z.number().min(10).max(60).optional(),
  terrain_correction: z
    .object({
      dem: z.string().max(300),
      geoid: z.string().max(40),
      median_range_shift_m: z.number(),
      field_relief_m: z.number().nonnegative(),
    })
    .optional(),
  orbit_state: z.string().nullable(),
  relative_orbit: z.number().int().nullable(),
  quantity: z.literal("gamma0"),
  input_units: z.literal("linear_power"),
  metrics: z.record(z.enum(names), statistic),
  valid_pixels: z.number().int().min(1).max(1048576),
  field_pixels: z.number().int().min(1).max(1048576),
  valid_coverage: z.number().min(0).max(1),
  pixel_spacing_m: z.array(z.number().positive()).length(2),
  limitations: z.array(z.string().max(500)).max(10),
  spatial: z.object({
    bounds: z.array(z.number()).length(4),
    crs: z.string().max(80),
    display_crs: z.literal("EPSG:3857"),
    affine: z.array(z.number()).length(6),
    width: z.number().int().min(1).max(192),
    height: z.number().int().min(1).max(192),
    display_ranges_db: z.record(z.enum(names), z.array(z.number()).length(2)),
    layers: z.record(
      z.enum(names),
      z
        .string()
        .max(250000)
        .regex(/^[A-Za-z0-9+/]+=*$/),
    ),
  }),
});
const keyFor = (farm, item) =>
  requestHash({
    method: methodFor(item),
    item,
    geometry: farm.boundaries.toObject ? farm.boundaries.toObject() : farm.boundaries,
  });
function publicProduct(row, farm) {
  const { layers, ...spatial } = row.spatial;
  return {
    ...row,
    spatial: { ...spatial, available_layers: Object.keys(layers) },
    geometry_matches: keyFor(farm, row.item_id) === row.key,
  };
}
async function list(farm) {
  const twin = await Twin.findById(farm._id).select("+radarProducts").lean();
  return (twin?.radarProducts || []).map((row) => publicProduct(row, farm));
}
async function processProductUnshared(farm, item) {
  const key = keyFor(farm, item);
  let twin = await Twin.findById(farm._id).select("+radarProducts").lean();
  const old = twin?.radarProducts?.find((row) => row.key === key);
  if (old) return { product: publicProduct(old, farm), duplicate: true };
  if ((twin?.radarProducts?.length || 0) >= 8)
    throw Object.assign(
      new Error(
        "Eight radar products are already preserved. Capacity reached; no scientific artifact was deleted.",
      ),
      { status: 409 },
    );
  const raw = await intelligence("/radar/process", { geometry: farm.boundaries.toObject(), item_id: item });
  if (raw.status !== "available") return { unavailable: raw };
  const data = resultSchema.parse(raw);
  if (
    data.item_id !== item ||
    data.method !== methodFor(item) ||
    Date.parse(data.acquired_at) > Date.now() ||
    data.valid_pixels > data.field_pixels ||
    Math.abs(data.valid_coverage - data.valid_pixels / data.field_pixels) > 1e-6
  )
    throw new Error("Inconsistent radar processing evidence");
  for (const encoded of Object.values(data.spatial.layers)) {
    const png = Buffer.from(encoded, "base64");
    if (
      png.length < 24 ||
      png.length > 190000 ||
      png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
      png.readUInt32BE(16) !== data.spatial.width ||
      png.readUInt32BE(20) !== data.spatial.height
    )
      throw new Error("Invalid radar preview");
  }
  const original = farm.toObject();
  const field = Object.fromEntries(
    ["_id", "farmName", "cropType", "district", "area", "areaSource", "createdAt", "location", "boundaries"]
      .filter((name) => original[name] !== undefined)
      .map((name) => [name, original[name]]),
  );
  const product = {
    ...data,
    key,
    geometry: original.boundaries,
    location: original.location,
    farm_snapshot: field,
  };
  // The original field geometry travels with the observation even after a later correction.
  try {
    await Twin.updateOne({ _id: farm._id }, { $setOnInsert: { _id: farm._id } }, { upsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  const saved = await Twin.findOneAndUpdate(
    { _id: farm._id, "radarProducts.key": { $ne: key }, "radarProducts.7": { $exists: false } },
    { $push: { radarProducts: product } },
    { returnDocument: "after" },
  )
    .select("+radarProducts")
    .lean();
  twin = saved || (await Twin.findById(farm._id).select("+radarProducts").lean());
  const stored = twin.radarProducts.find((row) => row.key === key);
  if (!stored)
    throw Object.assign(new Error("Radar storage capacity reached. Existing artifacts were preserved."), {
      status: 409,
    });
  return { product: publicProduct(stored, farm), duplicate: !saved };
}
async function image(farm, key, layer) {
  if (!/^[a-f0-9]{64}$/.test(key) || !names.includes(layer)) return null;
  const twin = await Twin.findById(farm._id).select("+radarProducts").lean();
  const encoded = twin?.radarProducts?.find((row) => row.key === key)?.spatial.layers[layer];
  return encoded ? Buffer.from(encoded, "base64") : null;
}
module.exports = { list, processProduct, image, keyFor };
const pending = new Map();
async function processProduct(farm, item) {
  const key = String(farm._id) + ":" + keyFor(farm, item);
  if (pending.has(key))
    return pending.get(key).then((result) => (result.unavailable ? result : { ...result, duplicate: true }));
  if (pending.size >= 16)
    throw Object.assign(new Error("Radar processing capacity reached. Retry shortly."), { status: 503 });
  const operation = processProductUnshared(farm, item).finally(() => pending.delete(key));
  pending.set(key, operation);
  return operation;
}
