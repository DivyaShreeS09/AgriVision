// Copy only existing field geometry and scientific evidence into a new local
// test namespace. No users, receipts, credentials or provider requests are read.
const { execFileSync } = require("node:child_process");
const { randomBytes, createHash } = require("node:crypto");
const mongoose = require("mongoose");
const [sourceContainer, targetContainer, sourceDatabase] = process.argv.slice(2);
if (
  !/^[a-f0-9]{12,64}$/.test(sourceContainer || "") ||
  !/^agrisphere_test_[a-z0-9_]+$/.test(targetContainer || "") ||
  !/^agrisphere_test_[a-f0-9]{16}$/.test(sourceDatabase || "")
)
  throw new Error("Explicit monitor container and isolated test namespace required");
const docker = (args, input) =>
  execFileSync("docker", args, { encoding: "utf8", input, maxBuffer: 32000000, timeout: 120000 });
const source = JSON.parse(docker(["inspect", sourceContainer]))[0];
if (!/^\/agrisphere-monitor-[a-f0-9]+-mongodb-1$/.test(source.Name))
  throw new Error("Only original acceptance monitor evidence may be inspected");
const database = "agrisphere_test_" + randomBytes(8).toString("hex");
const names = ["farms", "observations", "satellitepreviews"];
const raw = docker([
  "exec",
  sourceContainer,
  "mongosh",
  "--quiet",
  "--eval",
  `const d=db.getSiblingDB(${JSON.stringify(sourceDatabase)});print(EJSON.stringify(Object.fromEntries(${JSON.stringify(names)}.map(n=>[n,d.getCollection(n).find().sort({_id:1}).toArray()])),{relaxed:false}));`,
]);
(async () => {
  try {
    await mongoose.connect("mongodb://127.0.0.1:27027/" + database, { serverSelectionTimeoutMS: 5000 });
    const EJSON = mongoose.mongo.BSON.EJSON,
      payload = EJSON.parse(raw, { relaxed: false });
    for (const [name, rows] of Object.entries(payload))
      if (rows.length) await mongoose.connection.collection(name).insertMany(rows);
    const copied = {};
    for (const name of names)
      copied[name] = await mongoose.connection.collection(name).find().sort({ _id: 1 }).toArray();
    if (EJSON.stringify(copied, { relaxed: false }) !== raw.trim())
      throw new Error("Copied evidence differs");
    const Farm = require("../models/Farm"),
      Observation = require("../models/Observation"),
      Preview = require("../models/SatellitePreview");
    const farms = await Farm.find().lean();
    let checked = 0;
    for (const farm of farms) {
      const observations = await Observation.find({ farmId: farm._id }).sort({ acquiredAt: 1 }).lean();
      if (!observations.length) continue;
      const previews = await Preview.find({ farmId: farm._id })
        .select("processedAt metadata.processed_at")
        .lean();
      for (const observation of observations) {
        if (
          observation.spatialState === "expected" &&
          !require("../services/satelliteObservations").matchingPreview(
            observation,
            previews.find((p) => String(p._id) === String(observation._id)),
          )
        )
          throw new Error("Original scientific artifact mismatch");
      }
      // This is an isolated test scope, NOT a claimed actual cropping season.
      const season = {
        _id: new mongoose.Types.ObjectId(),
        farmId: farm._id,
        startDate: require("../services/localDates").indianDate(observations[0].acquiredAt),
        endDate: require("../services/localDates").indianDate(observations.at(-1).acquiredAt),
        status: "closed",
        mode: "single_crop",
        crops: [{ crop: farm.cropType }],
        areaHa: farm.area,
        events: [],
      };
      const result = await require("../services/seasonIntelligence").assessSeason(farm, season, {
        loadSeasons: async () => [],
      });
      if (
        result.satellite_reference.observations.length !== observations.length ||
        result.accounting.receiptPaise !== 0 ||
        result.assessment.status !== "unavailable"
      )
        throw new Error("Historical season scope leaked or fabricated evidence");
      checked += observations.length;
    }
    process.stdout.write(
      JSON.stringify({
        status: "passed",
        copied_field_records: farms.length,
        existing_scientific_observations: checked,
        source_unchanged: true,
        copy_checksum: createHash("sha256").update(raw.trim()).digest("hex"),
        validation: "stored provider evidence only; not agricultural field validation",
      }) + "\n",
    );
    process.stdout.write(
      execFileSync(
        process.execPath,
        [require("node:path").join(__dirname, "verify-recovery.js"), targetContainer, database],
        { encoding: "utf8", timeout: 120000 },
      ),
    );
  } finally {
    if (mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
})().catch(() => {
  console.error("Isolated saved-evidence verification failed");
  process.exitCode = 1;
});
