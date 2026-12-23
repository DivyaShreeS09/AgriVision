const { z } = require("zod");
const quantities = {
  soil_moisture: { unit: "m3/m3", min: 0, max: 1 },
  rainfall: { unit: "mm", min: 0, max: 100000 },
  temperature: { unit: "degC", min: -90, max: 70 },
  humidity: { unit: "%", min: 0, max: 100 },
  water_level: { unit: "m", min: -1000, max: 1000 },
  irrigation_flow: { unit: "L/min", min: 0, max: 1000000 },
};
const reading = z
  .object({
    sampleId: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),
    observedAt: z.iso.datetime({ offset: true }),
    value: z.number().finite(),
    periodMinutes: z.number().int().min(1).max(1440).optional(),
  })
  .strict();
function validateReading(input, device, now = new Date()) {
  const data = reading.parse(input),
    spec = quantities[device.quantity],
    at = Date.parse(data.observedAt);
  if (!spec || device.unit !== spec.unit || data.value < spec.min || data.value > spec.max)
    throw Object.assign(new Error("Measurement quantity/unit/range is invalid"), { status: 422 });
  if (at > +now + 120000 || at < +now - 30 * 86400000)
    throw Object.assign(
      new Error("Measurement timestamp must be within the past30days and not more than2minutes ahead"),
      { status: 422 },
    );
  if (device.quantity === "rainfall" && !data.periodMinutes)
    throw Object.assign(new Error("Rainfall requires its accumulation interval in minutes"), { status: 422 });
  return { ...data, observedAt: new Date(data.observedAt) };
}
async function recentSensorEvidence(farmId, now = new Date()) {
  const rows = await require("../models/FieldSensor")
    .Measurement.find({ farmId, observedAt: { $gte: new Date(+now - 86400000), $lte: now } })
    .sort({ observedAt: -1, _id: -1 })
    .limit(100)
    .lean();
  return {
    kind: "owner_device_measurements",
    status: rows.length ? "available" : "unavailable",
    readings: rows,
    limitations: [
      "Device identity is authenticated; sensor accuracy and physical installation are not independently verified.",
      "Calibration metadata is owner entered. Point readings must not be treated as whole-field measurements.",
      "Rainfall accumulations require matching intervals; irrigation flow is not applied water depth.",
    ],
  };
}
module.exports = { quantities, validateReading, recentSensorEvidence };
