const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { randomBytes, randomUUID } = require("node:crypto"),
  mongoose = require("mongoose"),
  { createServer } = require("node:http");
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/agrisphere_test_" + randomBytes(8).toString("hex");
Object.assign(process.env, {
  JWT_SECRET: randomBytes(32).toString("hex"),
  EMAIL_ENABLED: "false",
  NODE_ENV: "development",
  INTELLIGENCE_API_KEY: randomBytes(32).toString("hex"),
  ASSISTANT_OLLAMA_ENABLED: "false",
  ALERT_POLLING_ENABLED: "false",
});
const { server } = require("../server");
test("planning and assistant routes stay owner scoped", async () => {
  const science = createServer(async (req, res) => {
    for await (const _ of req);
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/climatology")
      return res.end(
        JSON.stringify({
          status: "available",
          source: "fixture",
          source_url: "https://example.test/",
          period: "fixture",
          retrieved_at: new Date().toISOString(),
          limitations: "fixture",
          mean_temperature_c: Array(12).fill(27),
          rain_mm_per_day: Array(12).fill(4),
        }),
      );
    if (req.url === "/soil")
      return res.end(
        JSON.stringify({
          status: "available",
          source: "fixture",
          retrieved_at: new Date().toISOString(),
          properties: [{ property: "phh2o", mean: 7, unit: "pH" }],
        }),
      );
    res.writeHead(503);
    res.end("{}");
  });
  try {
    await new Promise((r) => science.listen(0, "127.0.0.1", r));
    process.env.INTELLIGENCE_URL = "http://127.0.0.1:" + science.address().port;
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 4000 });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const base = "http://127.0.0.1:" + server.address().port + "/api";
    const call = async (path, method = "GET", body, cookie) => {
      const r = await fetch(base + path, {
        method,
        headers: {
          Origin: "http://localhost:3000",
          "Content-Type": "application/json",
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      return {
        status: r.status,
        data: await r.json().catch(() => null),
        cookie: r.headers.get("set-cookie")?.split(";")[0],
      };
    };
    const join = async (name) => {
      const r = await call("/users/register", "POST", {
        name,
        role: "farmer",
        email: name + randomBytes(6).toString("hex") + "@example.test",
        password: randomBytes(16).toString("hex"),
      });
      assert.equal(r.status, 201);
      return r.cookie;
    };
    const owner = await join("Owner"),
      other = await join("Other");
    const farm = (
      await call(
        "/farms/add",
        "POST",
        {
          farmName: "Plan field",
          cropType: "Rice",
          location: { lng: 78.001, lat: 10.001 },
          boundaries: [
            [78, 10],
            [78.002, 10],
            [78.002, 10.002],
            [78, 10.002],
          ],
        },
        owner,
      )
    ).data.data;
    const root = "/planning/farms/" + farm._id;
    assert.equal((await call(root + "/soil")).status, 401);
    for (const [p, m, b] of [
      ["/soil"],
      ["/resources"],
      ["/suitability", "POST", { sowingMonth: 6, irrigated: true }],
      ["/soil-tests", "POST", {}],
    ])
      assert.equal((await call(root + p, m, b, other)).status, 404, p);
    assert.equal((await call("/planning/alerts?farmId=" + farm._id, "GET", undefined, other)).status, 404);
    const body = {
      requestId: randomUUID(),
      sampleDate: "2026-01-10",
      laboratory: "District laboratory",
      depthCm: [0, 15],
      ph: 5.5,
      nitrogenKgHa: 200,
    };
    const saved = await call(root + "/soil-tests", "POST", body, owner);
    assert.equal(saved.status, 201, JSON.stringify(saved.data));
    assert.equal((await call(root + "/soil-tests", "POST", body, owner)).data.duplicate, true);
    assert.equal((await call(root + "/soil-tests", "POST", { ...body, ph: 6 }, owner)).status, 409);
    for (const bad of [
      { ...body, requestId: randomUUID(), sampleDate: "2099-01-01" },
      { ...body, requestId: randomUUID(), ph: 14 },
      { requestId: randomUUID(), sampleDate: "2026-01-10", laboratory: "L", depthCm: [0, 15] },
      { ...body, requestId: randomUUID(), depthCm: [15, 0] },
    ])
      assert.equal((await call(root + "/soil-tests", "POST", bad, owner)).status, 400);
    assert.equal(
      (
        await call(
          root + "/soil-tests",
          "POST",
          { ...body, requestId: randomUUID(), plotId: "a".repeat(24) },
          owner,
        )
      ).status,
      404,
    );
    let soil = (await call(root + "/soil", "GET", undefined, owner)).data.data;
    assert.equal(soil.tests[0].ratings.nitrogenKgHa, "low");
    assert.equal(soil.modeled.properties[0].mean, 7);
    let fit = (await call(root + "/suitability", "POST", { sowingMonth: 6, irrigated: true }, owner)).data
      .data;
    assert.equal(fit.soil_ph.basis, "laboratory_report");
    assert.equal(fit.soil_ph.value, 5.5);
    assert.equal(fit.crops.length, 22);
    assert.equal(
      (
        await call(
          root + "/soil-tests/" + saved.data.data._id + "/void",
          "POST",
          { reason: "Wrong field" },
          other,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await call(
          root + "/soil-tests/" + saved.data.data._id + "/void",
          "POST",
          { reason: "Wrong field" },
          owner,
        )
      ).status,
      200,
    );
    fit = (await call(root + "/suitability", "POST", { sowingMonth: 6, irrigated: true }, owner)).data.data;
    assert.equal(fit.soil_ph.basis, "modeled_estimate");
    soil = (await call(root + "/soil", "GET", undefined, owner)).data.data;
    assert.equal(soil.tests[0].voidReason, "Wrong field");
    assert.equal((await call("/planning/schemes", "GET", undefined, owner)).data.data.schemes.length, 9);
    assert.equal(
      (await call("/planning/pests?crop=Paddy", "GET", undefined, owner)).data.data.pests.length,
      4,
    );
    const season = await require("../models/FarmSeason").create({
      farmId: farm._id,
      requestId: randomUUID(),
      name: "Samba",
      startDate: "2026-08-01",
      areaHa: 1,
      mode: "sole",
      crops: [{ crop: "Rice" }],
      events: [
        {
          requestId: randomUUID(),
          kind: "expense",
          date: "2026-08-02",
          amountPaise: 123400,
          costClass: "variable",
          recordedAt: new Date(),
        },
      ],
    });
    assert.equal(
      (await call(root + "/resources", "GET", undefined, owner)).data.data.seasons[0].name,
      "Samba",
    );
    const ask = (input, cookie) => call("/assistant/ask", "POST", { language: "en", ...input }, cookie);
    assert.equal((await ask({ question: "my costs" })).status, 401);
    assert.equal((await ask({ question: "my costs", farmId: farm._id }, other)).status, 404);
    const own = (
      await ask({ question: "What are my costs?", farmId: farm._id, seasonId: String(season._id) }, owner)
    ).data.data;
    assert.equal(own.mode, "records");
    assert.match(own.facts[0].en, /₹1,234/);
    assert.equal(
      (await ask({ question: "my costs", language: "en", farmId: farm._id, extra: 1 }, owner)).status,
      400,
    );
    const before = await require("../models/FarmSeason").findById(season._id).lean();
    const draft = (
      await ask({ question: "Record that water is standing near the bund", farmId: farm._id }, owner)
    ).data.data;
    assert.equal(draft.draft.note, "water is standing near the bund");
    assert.deepEqual(
      await require("../models/FarmSeason").findById(season._id).lean(),
      before,
      "A draft writes nothing",
    );
    const { notifyAffectedFarmers } = require("../services/officialAlerts");
    await require("../models/Farm").updateOne({ _id: farm._id }, { district: "Madurai" });
    const load = async () => ({
      alerts: [{ id: "9999999", issuer: "Fixture", message: "Fixture alert", districts: ["Madurai"] }],
    });
    assert.equal(await notifyAffectedFarmers(new Date(), load), 1);
    assert.equal(await notifyAffectedFarmers(new Date(), load), 0, "One notice per alert");
    process.env.INTELLIGENCE_URL = "http://127.0.0.1:1";
    const range = { start_date: "2026-01-01", end_date: "2026-01-31" };
    const offline = await call(`/intelligence/${farm._id}/satellite/search`, "POST", range, owner);
    assert.equal(offline.status, 503, "An unreachable science service is reported as unavailable");
  } finally {
    if (mongoose.connection.name?.startsWith("agrisphere_test_")) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    server.close();
    server.closeAllConnections?.();
    science.close();
  }
});
