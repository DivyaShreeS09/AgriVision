import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";

export async function sessionTwoAcceptance(page, origin, root, mongo, waitForGlobalQuota) {
  assert.match(new URL(mongo).pathname, /^\/agrivision_test_[a-f0-9]{16}$/);
  const require = createRequire(path.join(root, "backend", "package.json")),
    mongoose = require("mongoose");
  const db = await mongoose.createConnection(mongo).asPromise();
  const extraContexts = [];
  const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  async function api(p, body, client = page, method = "post") {
    const response = await client.request[method](origin + "/api" + p, {
      headers: { Origin: origin },
      data: body,
    });
    return { response, body: await response.json() };
  }
  async function actor(role, name) {
    const context = await page
      .context()
      .browser()
      .newContext({ viewport: { width: 1280, height: 900 } });
    extraContexts.push(context);
    const p = await context.newPage(),
      email = (name + randomBytes(6).toString("hex") + "@example.test").toLowerCase();
    const result = await api(
      "/users/register",
      { name, email, role, password: randomBytes(16).toString("hex") },
      p,
    );
    assert.equal(result.response.status(), 201);
    const user = await db.collection("users").findOne({ email });
    assert.ok(user);
    return { page: p, user };
  }
  try {
    const created = await api("/farms/add", {
      farmName: "Session2 browser fixture",
      cropType: "Rice",
      district: "Madurai",
      location: { lng: 78.101, lat: 9.911 },
      boundaries: [
        [78.1, 9.91],
        [78.102, 9.91],
        [78.102, 9.912],
        [78.1, 9.912],
      ],
    });
    assert.equal(created.response.status(), 201);
    const farm = created.body.data;
    await page.goto(origin + "/farms");
    const diary = page.getByRole("region", { name: "Farm diary and accounts", exact: true });
    await diary.waitFor();
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByLabel("Workspace detail", { exact: false }).selectOption("farmer");
    await page.reload();
    await page.locator("html[data-experience=farmer]").waitFor();
    assert.equal(await page.getByLabel("Workspace detail", { exact: false }).inputValue(), "farmer");
    await page.getByLabel("Workspace detail", { exact: false }).selectOption("professional");
    await diary.getByText("Private field sensor connections", { exact: true }).click();
    await diary.getByLabel("Device name", { exact: true }).fill("Browser device fixture");
    await diary.getByLabel("Measured quantity", { exact: true }).selectOption("temperature");
    await diary
      .getByLabel("Calibration method", { exact: true })
      .fill("Controlled browser fixture; no instrument");
    await diary
      .getByLabel("Calibration reference or instrument", { exact: true })
      .fill("No physical sensor verification");
    await diary.getByLabel("Calibration date", { exact: true }).fill(today);
    let wait = page.waitForResponse((r) => r.url().endsWith("/devices") && r.request().method() === "POST");
    await diary.getByRole("button", { name: "Register a sensor", exact: true }).click();
    const enrolled = await wait;
    assert.equal(enrolled.status(), 201);
    const device = (await enrolled.json()).data;
    assert.equal(/^[a-f0-9]{64}$/.test(device.key), true);
    await diary.getByRole("button", { name: "Hide key", exact: true }).click();
    const payload = {
      deviceId: device.device._id,
      readings: [{ sampleId: "browser_fixture_sample", observedAt: new Date().toISOString(), value: 25.125 }],
    };
    const sent = await page.request.post(origin + "/api/sensors/measurements", {
      headers: { Origin: origin, "X-Device-Key": device.key },
      data: payload,
    });
    assert.equal(sent.status(), 200);
    await diary.getByText("Private field sensor connections", { exact: true }).click();
    await diary.getByText("Private field sensor connections", { exact: true }).click();
    await diary.getByText("temperature: 25.125 degC", { exact: false }).waitFor();
    wait = page.waitForResponse((r) => r.url().endsWith("/revoke"));
    await diary.getByRole("button", { name: "Revoke device", exact: true }).click();
    assert.equal((await wait).status(), 200);
    assert.equal(
      (
        await page.request.post(origin + "/api/sensors/measurements", {
          headers: { Origin: origin, "X-Device-Key": device.key },
          data: payload,
        })
      ).status(),
      401,
    );
    const seasonResult = await api(`/farms/${farm._id}/lifecycle/seasons`, {
      requestId: randomUUID(),
      name: "Browser evidence season",
      startDate: "2025-02-01",
      mode: "single_crop",
      crops: [{ crop: "Rice", variety: "Recorded test variety" }],
    });
    assert.equal(seasonResult.response.status(), 201);
    const season = seasonResult.body.data,
      base = `/farms/${farm._id}/lifecycle/seasons/${season._id}`;
    await page.reload();
    await diary.getByLabel("Season history", { exact: true }).selectOption(season._id);
    const offline = page.getByRole("region", { name: "Offline diary synchronization", exact: true });
    await page.evaluate(() => {
      window.SpeechRecognition = class {
        constructor() {
          window.__speechFixture = this;
        }
        start() {}
        stop() {
          this.onend?.();
        }
      };
    });
    await diary.getByLabel("What happened?", { exact: true }).fill("");
    await diary.getByRole("button", { name: "Dictate this note", exact: true }).click();
    await page.evaluate(() => {
      const engine = window.__speechFixture;
      engine.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "Field check" } }] });
      engine.onresult({
        resultIndex: 1,
        results: [
          { isFinal: true, 0: { transcript: "Field check" } },
          { isFinal: true, 0: { transcript: "completed" } },
        ],
      });
      engine.onresult({
        resultIndex: 1,
        results: [
          { isFinal: true, 0: { transcript: "Field check" } },
          { isFinal: true, 0: { transcript: "completed" } },
        ],
      });
    });
    assert.equal(
      await diary.getByLabel("What happened?", { exact: true }).inputValue(),
      "Field check completed",
    );
    await diary.getByRole("button", { name: "Stop dictation", exact: true }).click();
    await diary.getByRole("button", { name: "Dictate this note", exact: true }).click();
    await page.evaluate(() => window.__speechFixture.onerror());
    await diary.getByRole("button", { name: "Dictate this note", exact: true }).waitFor();
    console.log(
      "PASS cumulative speech result deduplication and permission-error recovery (browser API fixture)",
    );

    await offline.getByRole("checkbox").check();
    await diary
      .getByLabel("What happened?", { exact: true })
      .fill("Offline acceptance draft; not real field evidence");
    await page.evaluate(() => {
      window.speechSynthesis.getVoices = () => [];
    });
    await diary.getByRole("button", { name: "Read note aloud", exact: true }).click();
    await diary
      .getByText("No installed local voice for this language. Read-aloud is unavailable.", { exact: true })
      .waitFor();
    await page.context().setOffline(true);
    await diary.getByRole("button", { name: "Save record", exact: true }).click();
    await offline.getByText("Pending on this device", { exact: false }).waitFor();
    await page.context().setOffline(false);
    await page.reload();
    await offline.getByText("Pending on this device", { exact: false }).waitFor();
    const eventsUrl = origin + "/api" + base + "/events";
    let attempted = 0;
    await page.route("**/api/users/me", (route) =>
      route.fulfill({ status: 200, json: { success: true, data: { id: "aaaaaaaaaaaaaaaaaaaaaaaa" } } }),
    );
    await offline.getByRole("button", { name: "Synchronize pending records", exact: true }).click();
    await offline
      .getByText("Sign in to the original owner account before synchronization. Drafts were retained.", {
        exact: true,
      })
      .waitFor();
    await page.unroute("**/api/users/me");
    await page.route("**/api/users/me", (route) =>
      route.fulfill({ status: 401, json: { message: "Controlled expired session fixture" } }),
    );
    await offline.getByRole("button", { name: "Synchronize pending records", exact: true }).click();
    await offline
      .getByText("Sign in to the original owner account before synchronization. Drafts were retained.", {
        exact: true,
      })
      .waitFor();
    await page.unroute("**/api/users/me");

    await page.route(eventsUrl, async (route) => {
      attempted++;
      await route.fetch();
      await route.abort("failed");
    });
    await offline.getByRole("button", { name: "Synchronize pending records", exact: true }).click();
    await offline
      .getByText("Connection interrupted. Pending drafts are retained with the same request IDs.", {
        exact: true,
      })
      .waitFor();
    assert.equal(attempted, 1);
    await page.unroute(eventsUrl);
    await offline.getByRole("button", { name: "Synchronize pending records", exact: true }).click();
    await offline.getByText("Pending on this device", { exact: false }).waitFor({ state: "detached" });
    const offlineRows = await db
      .collection("farmseasons")
      .findOne({ _id: new mongoose.Types.ObjectId(season._id) });
    assert.equal(
      offlineRows.events.filter((e) => e.note === "Offline acceptance draft; not real field evidence").length,
      1,
    );
    await diary.getByLabel("Season history", { exact: true }).selectOption(season._id);
    await offline.getByRole("checkbox").check();
    await diary.getByLabel("What happened?", { exact: true }).fill("Conflicting offline acceptance draft");
    await diary.getByRole("button", { name: "Save record", exact: true }).click();
    await offline.getByText("Pending on this device", { exact: false }).waitFor();
    await page.route(eventsUrl, (route) =>
      route.fulfill({ status: 409, json: { message: "Controlled closed-season conflict fixture" } }),
    );
    await offline.getByRole("button", { name: "Synchronize pending records", exact: true }).click();
    await offline.getByText("Needs review; original record was not overwritten", { exact: false }).waitFor();
    await page.unroute(eventsUrl);
    page.once("dialog", (dialog) => dialog.accept());
    await offline.getByRole("button", { name: "Remove local draft", exact: true }).click();
    await offline
      .getByRole("button", { name: "Remove local draft", exact: true })
      .waitFor({ state: "detached" });
    await offline.getByRole("checkbox").uncheck();
    console.log(
      "PASS offline IndexedDB capture/reload, current-account isolation, lost-response idempotency and retained conflict review",
    );
    const record = await api(base + "/events", {
      requestId: randomUUID(),
      kind: "observation",
      date: today,
      note: "Browser symptom fixture; not a real field observation",
    });
    assert.equal(record.response.status(), 201);
    const event = record.body.data.events.at(-1),
      png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nGNgAAKeKPP/DOIzlP6bi/P8BwAeGATGiFr/QgAAAABJRU5ErkJggg==",
        "base64",
      );
    assert.equal(
      (
        await page.request.post(origin + "/api" + base + "/events/" + event._id + "/photo", {
          headers: { Origin: origin, "Content-Type": "image/png" },
          data: png,
        })
      ).status(),
      201,
    );
    await page.reload();
    await diary.getByText("Crop symptoms and private review", { exact: true }).click();
    await diary.getByLabel("Crop in this case", { exact: true }).fill("Rice");
    await diary.getByLabel("Symptoms first noticed", { exact: true }).fill(today);
    await diary
      .getByLabel("Describe what you observed", { exact: true })
      .fill("Controlled browser symptom fixture, not a diagnosis");
    await diary
      .getByLabel("Season with an existing private photograph (optional)", { exact: true })
      .selectOption(season._id);
    await diary.getByLabel("Photographed diary record", { exact: true }).selectOption(event._id);
    wait = page.waitForResponse((r) => r.url().endsWith("/crop-cases") && r.request().method() === "POST");
    await diary.getByRole("button", { name: "Open a private crop case", exact: true }).click();
    const caseResponse = await wait;
    assert.equal(caseResponse.status(), 201);
    const cropCase = (await caseResponse.json()).data;
    const shown = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(
      new Date(today),
    );
    const caseTitle = `Rice · ${shown} · Open`;
    await diary.getByText(caseTitle, { exact: true }).click();
    const caseDetails = diary.getByText(caseTitle, { exact: true }).locator("..");
    const staff = await actor("farmer", "BrowserStaff");
    await db.collection("users").updateOne({ _id: staff.user._id }, { $set: { role: "admin" } });
    assert.equal(
      (await staff.page.request.get(origin + `/api/crop-cases/${cropCase._id}/photo`)).status(),
      404,
    );
    await caseDetails
      .getByLabel("Agreed application staff reviewer ID", { exact: true })
      .fill(String(staff.user._id));
    await caseDetails.locator("input[name=consent]").check();
    wait = page.waitForResponse((r) => r.url().endsWith("/sharing") && r.request().method() === "PUT");
    await caseDetails.getByRole("button", { name: "Update or revoke sharing", exact: true }).click();
    assert.equal((await wait).status(), 200);
    await staff.page.goto(origin + "/action-rooms");
    await staff.page.getByText("Assigned crop-health discussions", { exact: true }).click();
    await staff.page.getByText(caseTitle, { exact: true }).click();
    const image = staff.page.getByAltText("Consented private case photograph, not a diagnosis", {
      exact: true,
    });
    await image.waitFor();
    await image.evaluate((node) => node.decode());
    await staff.page.getByLabel("Review next step", { exact: true }).selectOption("field_visit");
    await staff.page
      .getByLabel("Review or follow-up note", { exact: true })
      .fill("Controlled staff review fixture; field visit requested, no diagnosis");
    const reviewed = staff.page.waitForResponse((r) => r.url().endsWith("/events"));
    await staff.page.getByRole("button", { name: "Save case update", exact: true }).click();
    assert.equal((await reviewed).status(), 200);
    await page.reload();
    await diary.getByText("Crop symptoms and private review", { exact: true }).click();
    await diary.getByText(`Rice · ${shown} · Human review recorded`, { exact: true }).click();
    const revised = diary.getByText(`Rice · ${shown} · Human review recorded`, { exact: true }).locator("..");
    await revised.locator("input[name=consent]").uncheck();
    wait = page.waitForResponse((r) => r.url().endsWith("/sharing"));
    await revised.getByRole("button", { name: "Update or revoke sharing", exact: true }).click();
    assert.equal((await wait).status(), 200);
    assert.equal(
      (await staff.page.request.get(origin + `/api/crop-cases/${cropCase._id}/photo`)).status(),
      404,
    );
    // Controlled plan fixture uses the existing deterministic action builder.
    const action = require(path.join(root, "backend/services/farmTwin")).buildPlan({
        findings: [
          {
            category: "crop",
            title: "Browser fixture field check",
            explanation: "Inspect the recorded field symptom; controlled test only",
            evidence: { source: "Controlled browser fixture", timestamp: new Date().toISOString() },
          },
        ],
        generatedAt: new Date(),
      })[0],
      revision = createHash("sha256").update(randomUUID()).digest("hex");
    await db.collection("farmtwins").insertOne({
      _id: new mongoose.Types.ObjectId(farm._id),
      monitoring: false,
      notes: [],
      history: [],
      timeline: [],
      outcomes: [],
      plan: { revision, publishedAt: new Date(), actions: [action] },
    });
    const harvest = await api(base + "/events", {
      requestId: randomUUID(),
      kind: "harvest",
      date: today,
      quantity: 0,
      unit: "kg",
      note: "Controlled zero-harvest browser fixture",
    });
    assert.equal(harvest.response.status(), 201);
    await page.goto(origin + "/monitoring?farm=" + farm._id);
    await page.getByText("Farm evidence and action plan", { exact: true }).click();
    await page.getByRole("button", { name: "Accept check", exact: true }).click();
    await page.getByText("Link a performed action and its outcome", { exact: true }).click();
    await page.getByLabel("Season containing the actual record", { exact: true }).selectOption(season._id);
    await page
      .getByLabel("Actual diary record", { exact: true })
      .selectOption(harvest.body.data.events.at(-1)._id);
    wait = page.waitForResponse((r) => r.url().endsWith("/twin/outcomes"));
    await page.getByRole("button", { name: "Link stored evidence", exact: true }).click();
    assert.equal((await wait).status(), 200);
    await page.getByText("Recorded harvest: 0 kg", { exact: true }).waitFor();
    const current = await (await page.request.get(origin + "/api" + base)).json();
    assert.equal(
      (
        await api(
          base + "/crop-context",
          {
            revision: current.data.revision,
            cropIndex: 0,
            plantingDate: "2025-02-01",
            stageDurations: [20, 30, 40, 30],
          },
          page,
          "put",
        )
      ).response.status(),
      200,
    );
    assert.equal(
      (
        await api(`/intelligence/${farm._id}/satellite/process`, {
          sensor: "sentinel-2",
          start_date: "2025-02-01",
          end_date: "2025-02-11",
          max_cloud: 30,
          item_id: "edge-test-item",
        })
      ).response.status(),
      200,
    );
    // Every account in this suite shares one IP and its global quota.
    await waitForGlobalQuota(await page.request.get(origin + "/api/notifications"), 60);
    await page.reload();
    await page.getByRole("button", { name: "Satellite intelligence", exact: true }).click();
    await page.getByRole("button", { name: "Open satellite imagery", exact: true }).click();
    await page.getByRole("heading", { name: "Satellite imagery and index maps", exact: true }).waitFor();
    await page.locator("#preview-layer").selectOption("NDVI_ZONES");
    await page
      .getByText(
        "Pale sand, mid green and dark green mark lower, middle and upper NDVI rank groups in this acquisition. These are candidates for field inspection, not validated management zones or treatment prescriptions.",
        { exact: true },
      )
      .waitFor();
    const zones = await page.request.get(origin + `/api/intelligence/${farm._id}/satellite/previews`);
    assert.equal(zones.status(), 200);
    const preview = (await zones.json()).data;
    assert.ok(JSON.stringify(preview).includes("NDVI_ZONES"));
    await page.goto(origin + "/farms");
    await diary.getByLabel("Season history", { exact: true }).selectOption(season._id);
    await diary.getByText("Connect this season to field evidence", { exact: true }).click();
    await diary.getByText("Compare seasons at the same planting age", { exact: true }).click();
    await diary
      .getByRole("region", { name: "Planting-aligned source observations", exact: true })
      .getByRole("cell", { name: "9", exact: true })
      .waitFor();
    await diary.getByRole("button", { name: "Review current season evidence", exact: true }).click();
    await diary
      .getByRole("region", { name: "Accepted actions and season accounts", exact: true })
      .getByText("Current diary entry", { exact: false })
      .waitFor();
    await page.getByLabel("Display language").selectOption("ta");
    await page
      .getByRole("region", { name: "ஏற்ற பணிகளும் பருவக் கணக்குகளும்", exact: true })
      .getByText("தற்போதைய குறிப்பேட்டுப் பதிவு", { exact: false })
      .waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: path.join(root, "frontend", ".next-e2e", "season-outcomes-ta-390.png"),
      fullPage: true,
    });
    await page.getByLabel("காட்சி மொழி").selectOption("en");
    await page.setViewportSize({ width: 1280, height: 900 });
    const buyer = await actor("trader", "BrowserBuyer"),
      room = await api("/action-rooms/create", {
        title: "Session2 trace room",
        startTime: new Date().toISOString(),
        participants: [String(buyer.user._id)],
      });
    assert.equal(room.response.status(), 201);
    const listing = await api("/marketplace/create", {
      farmId: farm._id,
      cropName: "Rice",
      quantity: 100,
      qualityGrade: "A",
      pricePerUnit: 10,
    });
    assert.equal(listing.response.status(), 201);
    const reserved = await api(
      "/marketplace/buy",
      { listingId: listing.body.data._id, quantityToBuy: 20, requestId: randomUUID() },
      buyer.page,
    );
    assert.equal(reserved.response.status(), 201);
    await page.goto(origin + "/action-rooms");
    await page.getByRole("button", { name: "Session2 trace room", exact: true }).click();
    await page.getByText("Cooperative lots and transport planning", { exact: true }).click();
    await page.getByLabel("Lot name", { exact: true }).fill("Browser cooperative lot");
    await page.getByLabel("Lot crop", { exact: true }).fill("Rice");
    wait = page.waitForResponse(
      (r) => r.url().endsWith("/cooperative-lots") && r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Create a planning lot", exact: true }).click();
    const lotResponse = await wait;
    assert.equal(lotResponse.status(), 201);
    const lot = (await lotResponse.json()).data;
    await page
      .getByLabel("My reserved producer order", { exact: true })
      .selectOption(listing.body.data._id + "~" + reserved.body.data._id);
    const lotArticle = page.locator("article").filter({ hasText: "Browser cooperative lot" });
    await lotArticle.locator("input[name=consent]").check();
    wait = page.waitForResponse((r) => r.url().endsWith("/links"));
    await lotArticle.getByRole("button", { name: "Propose contribution", exact: true }).click();
    assert.equal((await wait).status(), 201);
    await buyer.page.goto(origin + "/action-rooms");
    await buyer.page.getByRole("button", { name: "Session2 trace room", exact: true }).click();
    await buyer.page.getByText("Cooperative lots and transport planning", { exact: true }).click();
    const accepted = buyer.page.waitForResponse((r) => r.url().endsWith("/accept"));
    await buyer.page.getByRole("button", { name: "Consent to room trace sharing", exact: true }).click();
    assert.equal((await accepted).status(), 200);
    await buyer.page.getByText("Mutually consented, uncancelled quantity: 20 kg", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Refresh lot trace", exact: true }).click();
    await page.getByText("Mutually consented, uncancelled quantity: 20 kg", { exact: true }).waitFor();
    await page.getByLabel("Planned transport time (your local time)", { exact: true }).fill(today + "T15:30");
    await page.getByLabel("Origin district", { exact: true }).fill("Madurai");
    await page.getByLabel("Destination district", { exact: true }).fill("Dindigul");
    wait = page.waitForResponse((r) => r.url().endsWith("/transport"));
    await page.getByRole("button", { name: "Save simulated transport plan", exact: true }).click();
    assert.equal((await wait).status(), 200);
    const qr = page.getByRole("img", { name: "QR code for authenticated lot trace", exact: true });
    await qr.waitFor();
    const decoded = await qr.evaluate(async (svg) => {
      if (!("BarcodeDetector" in window)) return { available: false };
      const formats = await window.BarcodeDetector.getSupportedFormats();
      if (!formats.includes("qr_code")) return { available: false };
      const img = new Image();
      img.src =
        "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 512;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, 512, 512);
      const values = await new window.BarcodeDetector({ formats: ["qr_code"] }).detect(canvas);
      return { available: true, value: values[0]?.rawValue };
    });
    if (decoded.available) assert.equal(decoded.value, origin + "/action-rooms?lot=" + lot._id);
    await buyer.page.goto(origin + "/action-rooms?lot=" + lot._id);
    await buyer.page.getByText("Mutually consented, uncancelled quantity: 20 kg", { exact: true }).waitFor();
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.screenshot({
      path: path.join(root, "frontend", ".next-e2e", "session2-lot-en-1280.png"),
      fullPage: true,
    });
    await page.getByLabel("Display language").selectOption("ta");
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    await page.screenshot({
      path: path.join(root, "frontend", ".next-e2e", "session2-lot-ta-390.png"),
      fullPage: true,
    });
    await page.route(/\/api\/cooperative-lots\?roomId=/, (route) =>
      route.fulfill({
        status: 503,
        json: { message: "Local provider request capacity reached. Retry shortly." },
      }),
    );
    await page.getByRole("button", { name: "தொகுப்புத் தடத்தைப் புதுப்பிக்கவும்", exact: true }).click();
    await page
      .getByText("சேவையின் ஒரேநேரக் கோரிக்கை வரம்பை அடைந்தது. சிறிது நேரம் கழித்து முயலவும்.", { exact: true })
      .waitFor();
    await page.screenshot({ path: path.join(root, "frontend", ".next-e2e", "cooperative-error-ta-390.png") });
    await page.unroute(/\/api\/cooperative-lots\?roomId=/);
    await page.getByRole("button", { name: "தொகுப்புத் தடத்தைப் புதுப்பிக்கவும்", exact: true }).click();
    await page.getByRole("heading", { name: "Browser cooperative lot · Rice", exact: true }).waitFor();
    for (const width of [320, 390, 768, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        true,
        "Horizontal overflow at " + width,
      );
    }
    console.log(
      "PASS Session2 browser: private sensor key/revoke, consented staff/photo/revocation, actual diary action/outcome, cooperative buyer consent, transport, protected trace, QR " +
        (decoded.available ? "independently decoded" : "rendered; platform decoder unavailable") +
        ", English/Tamil390/1280",
    );
  } finally {
    await db.close();
    await Promise.all(extraContexts.map((c) => c.close()));
  }
}
