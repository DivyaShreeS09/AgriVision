const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes, randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/agrisphere_test_" + randomUUID().replaceAll("-", "");
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.NODE_ENV = "development";
process.env.EMAIL_ENABLED = "false";
const { server } = require("../server");
const Twin = require("../models/FarmTwin");
const { processNext, enqueue } = require("../services/farmTwin");
const { eventDelay, recordEvent, recordRainfall, recordSignals } = require("../services/farmEvidenceEvents");
const { summarizePlan } = require("../services/farmPlanAssistant");
const { indianDate } = require("../services/localDates");
const Notification = require("../models/Notification");
const User = require("../models/User");

test("Farm twin persists owner evidence, guarded decisions and a recoverable plan", async () => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://localhost:3000";
  const api = "http://127.0.0.1:" + server.address().port + "/api";
  async function request(path, method = "GET", body, cookie) {
    const response = await fetch(api + path, {
      method,
      headers: { Origin: origin, "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    return {
      status: response.status,
      body: await response.json(),
      cookie: response.headers.get("set-cookie")?.split(";")[0],
    };
  }
  async function register() {
    const response = await request("/users/register", "POST", {
      name: "Fixture farmer",
      email: randomUUID() + "@example.test",
      password: randomBytes(24).toString("hex"),
      role: "farmer",
    });
    assert.equal(response.status, 201);
    return response.cookie;
  }
  try {
    const owner = await register(),
      other = await register();
    const farm = await request(
      "/farms/add",
      "POST",
      {
        farmName: "Twin fixture",
        cropType: "Rice",
        district: "Madurai",
        location: { lng: 78.001, lat: 10.001 },
        boundaries: [
          [78, 10],
          [78.002, 10],
          [78.002, 10.002],
          [78, 10.002],
        ],
      },
      owner,
    );
    assert.equal(farm.status, 201);
    const id = farm.body.data._id;
    const path = "/intelligence/" + id + "/twin";
    assert.equal((await request(path)).status, 401);
    assert.equal((await request(path, "GET", undefined, other)).status, 404);
    assert.equal((await request(path, "GET", undefined, owner)).body.data, null);
    const note = { id: randomUUID(), kind: "field", text: "Standing water observed" };
    const posted = await Promise.all([1, 2].map(() => request(path + "/notes", "POST", note, owner)));
    assert.ok(posted.every((result) => result.status === 200));
    assert.equal((await Twin.findById(id)).notes.length, 1);
    const requestId = randomUUID();
    await Promise.all(
      [requestId, randomUUID()].map((key) => request(path + "/runs", "POST", { requestId: key }, owner)),
    );
    let record = await Twin.findById(id).lean();
    assert.equal(record.run.status, "queued");
    assert.equal(record.recentRequests.length, 1);
    let time = new Date(Date.now() + 1000);
    const observationTime = time.toISOString();
    const clock = () => time;
    let evaluations = 0;
    const assess = async () => {
      evaluations++;
      return {
        status: "partial",
        sources: { vegetation: { status: "available", source: "Sentinel-2" } },
        findings: [
          {
            category: "vegetation",
            title: "Satellite moisture index has declined",
            explanation: "Inspect recent field conditions",
            evidence: { source: "Sentinel-2", timestamp: observationTime, change: -0.2 },
          },
          { category: "water", title: "Unattributed", evidence: { source: "provider" } },
        ],
      };
    };
    await Promise.all([processNext({ clock, assess }), processNext({ clock, assess })]);
    assert.equal(evaluations, 1);
    record = await Twin.findById(id).lean();
    assert.equal(record.run.status, "complete");
    assert.equal(record.plan.actions.length, 2);
    assert.equal(record.snapshot.evidence.weather.status, "unavailable");
    assert.equal(record.snapshot.fieldNotes[0].source, "farm_owner");
    const { revision, actions } = record.plan;
    const action = { revision, id: actions[0].id };
    assert.equal(
      (await request(path + "/actions", "PATCH", { ...action, status: "completed" }, owner)).status,
      409,
    );
    assert.equal(
      (await request(path + "/actions", "PATCH", { ...action, status: "accepted" }, other)).status,
      404,
    );
    for (const status of ["accepted", "accepted", "completed"]) {
      const applied = await request(path + "/actions", "PATCH", { ...action, status }, owner);
      assert.equal(applied.status, 200);
      assert.equal(applied.body.data.plan.actions[0].status, status);
      assert.equal(applied.body.data.run.lease, undefined);
    }
    // Simulate a process loss after the observation checkpoint but before publication.
    const checkpoint = { ...record.snapshot, findings: [], fieldNotes: [] };
    time = new Date(+time + 70000);
    await enqueue(id, record.run.id, time);
    assert.equal((await Twin.findById(id)).run.status, "complete");
    await enqueue(id, randomUUID(), time);
    await Twin.updateOne(
      { _id: id },
      {
        $set: {
          checkpoint,
          "run.status": "planning",
          "run.lease": randomUUID(),
          "run.attempts": 1,
          "run.availableAt": new Date(+time - 1),
        },
      },
    );
    await processNext({ clock, assess });
    record = await Twin.findById(id).lean();
    assert.equal(evaluations, 1);
    assert.equal(record.run.status, "complete");
    assert.equal(record.plan.actions.length, 0);
    assert.equal(record.history[0].actions[0].status, "completed");
    assert.equal(record.timeline.length, 2);
    assert.equal(
      (await request(path + "/actions", "PATCH", { ...action, status: "dismissed" }, owner)).status,
      409,
    );
    const enabled = await request(path + "/monitoring", "PUT", { enabled: true }, owner);
    assert.equal(enabled.status, 200);
    assert.equal(enabled.body.data.monitoring, true);
    time = new Date(Date.parse(enabled.body.data.nextRunAt) + 1000);
    await processNext({ clock, assess });
    assert.equal(evaluations, 2);
    const resumed = await Twin.findById(id);
    assert.equal(resumed.run.status, "complete");
    assert.equal(resumed.plan.actions.find((row) => row.id === action.id).status, "completed");
    assert.equal(
      (await request(path + "/monitoring", "PUT", { enabled: false }, owner)).body.data.monitoring,
      false,
    );
    time = new Date(+time + 70000);
    await enqueue(id, randomUUID(), time);
    const fail = async () => {
      throw new Error("fixture interruption");
    };
    for (const seconds of [15, 30, 45]) {
      assert.equal(await processNext({ clock, assess: fail }), true);
      time = new Date(+time + seconds * 1000);
    }
    record = await Twin.findById(id).lean();
    assert.equal(record.run.status, "failed");
    assert.equal(record.run.attempts, 3);
    assert.equal(record.run.failedStep, "observe");
    assert.ok(record.plan);
    assert.equal(await processNext({ clock, assess }), false);

    await Twin.updateOne(
      { _id: id },
      { $set: { monitoring: true, planAlerts: true, nextRunAt: new Date(+time + 86400000) } },
    );
    const date = (offset) => new Date(+time - offset * 86400000).toISOString().slice(0, 10);
    const rainfall = {
      status: "available",
      model: "ERA5",
      end_date: date(1),
      windows: [
        {
          status: "available",
          months: 3,
          start_date: date(91),
          reference_samples: 30,
          percentile: 20,
          median_difference_mm: -35,
        },
      ],
    };
    assert.equal(
      (await recordEvent(id, "satellite", ["sentinel-2", "fixture-1"], new Date(+time - 1000), time))
        .modifiedCount,
      1,
    );
    assert.equal(
      (await recordEvent(id, "satellite", ["sentinel-2", "fixture-1"], new Date(+time - 1000), time))
        .modifiedCount,
      0,
    );
    assert.equal((await recordRainfall(id, rainfall, time)).modifiedCount, 1);
    assert.equal(
      (
        await recordRainfall(
          id,
          { ...rainfall, recent_provenance: { retrieved_at: time.toISOString() } },
          time,
        )
      ).modifiedCount,
      0,
    );
    assert.equal(await processNext({ clock, assess }), false);
    time = new Date(+time + eventDelay);
    await Promise.all([processNext({ clock, assess }), processNext({ clock, assess })]);
    assert.equal(evaluations, 3);
    record = await Twin.findById(id).lean();
    assert.equal(record.snapshot.rainfall.percentile, 20);
    assert.equal(record.evidenceVersion, record.processedEvidenceVersion);
    assert.ok(record.plan.actions.some((action) => action.category === "rainfall"));
    assert.equal(await processNext({ clock, assess }), false);
    assert.equal(await processNext({ clock, assess }), false);
    const alerts = await Notification.find({ type: "FARM_PLAN_CHANGED" });
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].link, "/monitoring?farm=" + id);
    assert.equal(alerts[0].isRead, false);

    const signalDate = indianDate(time);
    const makeSignals = (rain, high, price) => ({
      weather: {
        status: "available",
        source: "Fixture forecast",
        retrieved_at: time.toISOString(),
        forecast: { time: [signalDate], precipitation_sum: [rain], temperature_2m_max: [high] },
      },
      market: {
        status: "available",
        source: "Fixture market report",
        unit: "INR/kg",
        report_date: signalDate,
        comparable_groups: [
          [
            {
              market: "Fixture market",
              district: "Madurai",
              variety: "Common",
              grade: "FAQ",
              modal_price_per_kg: price,
            },
          ],
        ],
      },
    });
    await recordSignals(id, makeSignals(5, 30, 20), time);
    const initial = await Twin.findById(id).lean();
    await recordSignals(id, makeSignals(6, 31, 20.5), time);
    assert.equal((await Twin.findById(id)).evidenceVersion, initial.evidenceVersion);
    await recordSignals(id, makeSignals(20, 34, 24), time);
    const changed = await Twin.findById(id).lean();
    assert.equal(changed.evidenceVersion, initial.evidenceVersion + 2);
    await recordSignals(id, makeSignals(20, 34, 24), time);
    assert.equal((await Twin.findById(id)).evidenceVersion, changed.evidenceVersion);
    time = new Date(+time + eventDelay);
    const changedAssessment = async () => {
      const assessment = await assess();
      assessment.findings.push(
        {
          category: "weather",
          title: "Updated fixture forecast",
          explanation: "Review field conditions",
          evidence: { source: "Fixture forecast", timestamp: time.toISOString(), rain_mm: 20 },
        },
        {
          category: "market",
          title: "Updated fixture report",
          explanation: "Confirm the reported price",
          evidence: { source: "Fixture market report", timestamp: signalDate, price_per_kg: 24 },
        },
      );
      return assessment;
    };
    assert.equal(await processNext({ clock, assess: changedAssessment }), true);
    const revised = await Twin.findById(id).lean();
    assert.notEqual(revised.plan.revision, changed.plan.revision);
    assert.ok(revised.plan.actions.some((item) => item.evidence.rain_mm === 20));
    assert.ok(revised.plan.actions.some((item) => item.evidence.price_per_kg === 24));

    process.env.EMAIL_MODE = "mailpit";
    process.env.APP_URL = origin;
    process.env.EMAIL_ENABLED = "true";
    process.env.FARM_PLAN_EMAIL_ENABLED = "true";
    const ownerAccount = await User.findByIdAndUpdate(
      farm.body.data.farmerId,
      { $set: { isVerified: true } },
      { returnDocument: "after" },
    );
    assert.ok(ownerAccount.email.endsWith("@example.test"));
    const mailId = randomBytes(12).toString("hex");
    const alert = {
      id: mailId,
      dueAt: time,
      attempts: 0,
      emailEligible: true,
      severity: "information",
      detail: {
        title: "Fixture recommendation",
        evidence: { source: "Fixture evidence", timestamp: signalDate },
      },
    };
    await Twin.updateOne({ _id: id }, { $set: { pendingAlert: alert, planAlertEmail: true } });
    await Promise.all([processNext({ clock, assess }), processNext({ clock, assess })]);
    await processNext({ clock, assess });
    const mailbox = "http://127.0.0.1:8025/api/v1";
    const messages = await (
      await fetch(mailbox + "/search?query=" + encodeURIComponent("to:" + ownerAccount.email), {
        signal: AbortSignal.timeout(4000),
      })
    ).json();
    const mail = (messages.messages || []).filter(
      (message) => message.Subject === "AgriVision farm plan updated",
    );
    assert.equal(mail.length, 1);
    const saved = await (
      await fetch(mailbox + "/message/" + mail[0].ID, { signal: AbortSignal.timeout(4000) })
    ).json();
    assert.match(saved.HTML, /Fixture evidence/);
    assert.ok(saved.HTML.includes("/monitoring?farm=" + id));
    await Twin.updateOne(
      { _id: id },
      { $set: { pendingAlert: { ...alert, id: randomBytes(12).toString("hex") }, planAlertEmail: false } },
    );
    await processNext({ clock, assess });
    const after = await (
      await fetch(mailbox + "/search?query=" + encodeURIComponent("to:" + ownerAccount.email), {
        signal: AbortSignal.timeout(4000),
      })
    ).json();
    assert.equal(
      after.messages.filter((message) => message.Subject === "AgriVision farm plan updated").length,
      1,
    );
    time = new Date(+time + 31 * 60000);
    const stale = {
      weather: {
        status: "partial",
        reason: "Weather forecast is stale or outside the current Indian calendar.",
      },
    };
    const beforeStale = await Twin.findById(id).lean();
    assert.equal(await processNext({ clock, assess }), false);
    assert.equal((await Twin.findById(id)).signals.weather.status, "stale");
    await recordSignals(id, stale, time);
    assert.equal((await Twin.findById(id)).evidenceVersion, beforeStale.evidenceVersion + 1);
    const scenarioId = randomUUID();
    await Twin.updateOne(
      { _id: id },
      {
        $push: {
          notes: {
            id: scenarioId,
            kind: "planning",
            at: time,
            source: "farm_owner",
            text: "Private educational scenario fixture",
          },
        },
      },
    );
    time = new Date(+time + eventDelay);
    assert.equal(await processNext({ clock, assess }), true);
    const scenarioAction = (await Twin.findById(id)).plan.actions.find(
      (action) => action.evidence.noteId === scenarioId,
    );
    assert.equal(scenarioAction.title, "Review the saved farm budget scenario");
    assert.doesNotMatch(scenarioAction.suggestion, /private educational scenario fixture/i);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.name.startsWith("agrisphere_test_")) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});

test("Local plan summary refuses unsupported or higher-risk changes and falls back", async () => {
  process.env.FARM_PLAN_OLLAMA_ENABLED = "true";
  const plan = {
    actions: [
      {
        id: "first",
        status: "proposed",
        category: "weather",
        priority: 1,
        suggestion: "private note deliberately excluded",
      },
      { id: "second", status: "proposed", category: "water", priority: 1 },
      { id: "third", status: "proposed", category: "market", priority: 3 },
    ],
  };
  try {
    let release;
    const inFlight = summarizePlan(
      plan,
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    assert.deepEqual(
      await summarizePlan(plan, async () => {
        assert.fail("Concurrent Ollama request");
      }),
      { mode: "rules", actionId: "first" },
    );
    release({ ok: true, json: async () => ({ message: { content: '{"index":0}' } }) });
    assert.deepEqual(await inFlight, { mode: "local", actionId: "first" });
    assert.deepEqual(
      await summarizePlan(plan, async (url, options) => {
        assert.match(url, /127.0.0.1:11434/);
        assert.doesNotMatch(options.body, /private note/);
        return { ok: true, json: async () => ({ message: { content: '{"index":1}' } }) };
      }),
      { mode: "local", actionId: "second" },
    );
    for (const content of ['{"index":2}', '{"index":1,"prediction":100}', '{"index":99}', "invalid"]) {
      assert.deepEqual(
        await summarizePlan(plan, async () => ({ ok: true, json: async () => ({ message: { content } }) })),
        { mode: "rules", actionId: "first" },
      );
    }
    assert.deepEqual(
      await summarizePlan(plan, async () => {
        throw new Error("Offline");
      }),
      { mode: "rules", actionId: "first" },
    );
  } finally {
    delete process.env.FARM_PLAN_OLLAMA_ENABLED;
  }
});
