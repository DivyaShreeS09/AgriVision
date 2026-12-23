// Bounded genuine-provider acceptance on NEW local processes/test DB only.
const { spawn } = require("node:child_process"),
  { randomBytes } = require("node:crypto"),
  fs = require("node:fs"),
  path = require("node:path"),
  net = require("node:net"),
  mongoose = require("mongoose");
const [latitude, longitude] = process.argv.slice(2).map(Number);
if (
  !Number.isFinite(latitude) ||
  !Number.isFinite(longitude) ||
  latitude < 8 ||
  latitude > 14 ||
  longitude < 76 ||
  longitude > 81
)
  throw new Error(
    "Provide an explicit representative Tamil Nadu latitude and longitude; no default field location is invented",
  );
const root = path.resolve(__dirname, "../.."),
  science = path.join(root, "ai-service"),
  cache = fs.mkdtempSync(path.join(science, ".cache", "live-ingestion-")),
  database = "agrisphere_test_" + randomBytes(8).toString("hex");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let child;
const report = {
  context: "Representative coordinate/provider test, not independent agricultural field validation",
  database_isolated: true,
  tests: [],
  providers: {},
};
async function start(port, key) {
  child = spawn(
    path.join(science, ".venv", "Scripts", "python.exe"),
    ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(port)],
    {
      cwd: science,
      windowsHide: true,
      stdio: "ignore",
      env: {
        ...process.env,
        AGRISPHERE_ENV: "development",
        INTELLIGENCE_API_KEY: key,
        OPEN_METEO_NONCOMMERCIAL: "true",
        COMMODITY_PROVIDER: "mandi",
        AGRISPHERE_CACHE: path.join(cache, "providers.sqlite"),
      },
    },
  );
  for (let i = 0; i < 40; i++) {
    if (child.exitCode !== null) throw new Error("Isolated scientific service exited");
    try {
      if ((await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(1000) })).ok) return;
    } catch {}
    await sleep(250);
  }
  throw new Error("Isolated scientific service startup timed out");
}
async function stop() {
  if (child && child.exitCode === null) {
    const current = child;
    await new Promise((resolve) => {
      current.once("exit", resolve);
      current.kill();
    });
  }
  child = null;
}
(async () => {
  try {
    const port = await new Promise((resolve) => {
        const s = net.createServer();
        s.listen(0, "127.0.0.1", () => {
          const p = s.address().port;
          s.close(() => resolve(p));
        });
      }),
      key = randomBytes(32).toString("hex");
    process.env.INTELLIGENCE_URL = `http://127.0.0.1:${port}`;
    process.env.INTELLIGENCE_API_KEY = key;
    await mongoose.connect("mongodb://127.0.0.1:27017/" + database, { serverSelectionTimeoutMS: 4000 });
    await require("../models/ProviderSnapshot").init();
    await start(port, key);
    const { intelligence } = require("../services/intelligenceService"),
      coords = { latitude, longitude };
    const weather = await intelligence("/weather", coords);
    report.providers.weather = {
      status: weather.status,
      reason_code: weather.reason_code || null,
      source: weather.source || null,
      retrieved_at: weather.retrieved_at || null,
      calendar_timezone: weather.calendar_timezone || null,
    };
    const market = await intelligence("/commodity?state=Tamil+Nadu");
    report.providers.commodity = {
      status: market.status,
      reason_code: market.reason_code || null,
      source: market.source || null,
      license: market.license || null,
      retrieved_at: market.provider_retrieved_at || null,
    };
    if (market.status === "available") {
      const store = require("../services/commodityStorage").storeCommodityPage;
      await store(market, { state: "Tamil Nadu" });
      await store(market, { state: "Tamil Nadu" });
      const count = await require("../models/CommodityPrice").countDocuments(),
        journals = await require("../models/DatasetIngestion").find({ sourceId: "agmarknet" }).lean();
      if (
        count !== market.records.length ||
        journals.length !== 1 ||
        journals[0].checkpoint.status !== "complete"
      )
        throw new Error("Live ingestion deduplication/checkpoint failed");
      report.tests.push("genuine commodity normalization/deduplication/provenance/checkpoint");
      report.providers.commodity.records = count;
      report.providers.commodity.observation_dates = [
        ...new Set(market.records.map((r) => r.observed_date)),
      ].sort();
    }
    if (weather.status === "available") {
      await stop();
      delete require.cache[require.resolve("../services/providerPersistence")];
      const saved = await intelligence("/weather", coords);
      if (!saved.persistence?.cache_hit || saved.retrieved_at !== weather.retrieved_at)
        throw new Error("Persistent cache restart evidence mismatch");
      report.tests.push("Mongo cache survives service stop/module reload with original retrieval time");
      await require("../models/ProviderSnapshot").updateMany(
        { kind: "snapshot", sourceId: "open-meteo" },
        { $set: { expiresAt: new Date(0) } },
      );
      const fallback = await intelligence("/weather", coords);
      if (
        fallback.status !== "partial" ||
        !fallback.cache_stale ||
        fallback.retrieved_at !== weather.retrieved_at
      )
        throw new Error("Unavailable provider fallback was mislabeled");
      report.tests.push("stale saved evidence remains partial; current forecasting withheld");
      await start(port, key);
      const response = await fetch(`http://127.0.0.1:${port}/weather`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Intelligence-Key": key },
        body: JSON.stringify(coords),
        signal: AbortSignal.timeout(30000),
      });
      const recovered = await response.json();
      if (!response.ok || !recovered.cache_hit || recovered.retrieved_at !== weather.retrieved_at)
        throw new Error("Scientific SQLite cache did not survive isolated restart");
      report.tests.push("actual isolated scientific restart retains validated provider cache");
    }
    report.status = report.tests.length ? "verified_in_stated_scope" : "externally_unavailable";
  } catch (error) {
    report.status = "failed";
    report.failure = error.name;
    process.exitCode = 1;
  } finally {
    await stop();
    if (mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    fs.writeFileSync(path.join(cache, "acceptance.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
    console.log(JSON.stringify(report));
  }
})();
