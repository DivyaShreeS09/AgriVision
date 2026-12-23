import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import mongoose from "../../backend/node_modules/mongoose/index.js";

// Replays saved benchmark pixels through the real authorization/API path.
// This never writes to the original collector or the application database.
export async function premiumReview({ page, root, mongo, farmId, auditLayout }) {
  assert.match(new URL(mongo).pathname, /^\/agrisphere_test_[a-f0-9]{16}$/);
  const pairs = mongoose.mongo.BSON.EJSON.parse(
    await readFile(path.join(root, "ai-service/.cache/premium-review-20261218/genuine-pair.json"), "utf8"),
  );
  assert.equal(pairs.length, 2);
  assert.deepEqual(pairs[0].farm.boundaries, pairs[1].farm.boundaries);
  const connection = await mongoose.createConnection(mongo).asPromise();
  try {
    const source = pairs[0].farm;
    const fields = Object.fromEntries(
      Object.entries(source).filter(([key, value]) => key !== "_id" && value !== undefined),
    );
    await connection.db
      .collection("farms")
      .updateOne(
        { _id: new mongoose.Types.ObjectId(farmId) },
        { $set: { ...fields, farmName: "Madurai benchmark (isolated review)" } },
      );
    for (const pair of pairs) {
      await connection.db
        .collection("observations")
        .insertOne({ ...pair.observation, farmId: new mongoose.Types.ObjectId(farmId) });
      await connection.db
        .collection("satellitepreviews")
        .insertOne({ ...pair.preview, farmId: new mongoose.Types.ObjectId(farmId) });
    }
  } finally {
    await connection.close();
  }
  const geometry = [];
  let limitedUntil = 0,
    reserveUntil = 0;
  const observeLimit = (response) => {
    const header = response.headers().ratelimit ?? "";
    const remaining = /remaining=(\d+)/.exec(header),
      reset = /reset=(\d+)/.exec(header),
      limit = /limit=(\d+)/.exec(header);
    if (remaining && reset && limit && Number(remaining[1]) < Math.min(30, Number(limit[1]) / 3))
      reserveUntil = Math.max(reserveUntil, Date.now() + Math.min(60, Number(reset[1])) * 1000);
    if (response.status() === 429) {
      limitedUntil = Math.max(
        limitedUntil,
        Date.now() + Math.min(60, Number(response.headers()["retry-after"]) || 60) * 1000,
      );
      console.log("Observed HTTP429:", new URL(response.url()).pathname);
    }
  };
  const respectBudget = async () => {
    const until = Math.max(limitedUntil, reserveUntil);
    if (until > Date.now()) {
      console.log("Respecting actual server rate-limit budget before next workflow");
      await page.waitForTimeout(until - Date.now() + 1000);
    }
  };
  const readSavedImage = async (url) => {
    let response = await page.request.get(url);
    if (response.status() === 429) {
      console.log("Saved-image verification reached the existing stored-read quota; respecting Retry-After");
      await page.waitForTimeout((Number(response.headers()["retry-after"]) || 60) * 1000 + 1000);
      response = await page.request.get(url);
    }
    observeLimit(response);
    return response;
  };
  page.on("response", observeLimit);
  for (const [route, name] of process.env.AGRISPHERE_MASTER_FAST === "1"
    ? []
    : [
        ["dashboard", "dashboard-populated"],
        ["farms", "farms-populated"],
        ["marketplace", "marketplace-populated"],
        ["auctions", "auctions-populated"],
        ["action-rooms", "collaboration-populated"],
        ["loans", "finance-populated"],
        ["settings", "settings"],
      ]) {
    await respectBudget();
    await page.goto("http://localhost:3100/" + route);
    await page.getByRole("heading", { level: 1 }).first().waitFor();
    if (route === "dashboard") {
      await page.getByRole("button", { name: "Check weather and recent imagery", exact: true }).click();
      await page.getByRole("link", { name: "Open field assessment", exact: true }).waitFor();
    }
    if (route === "farms") await page.getByLabel("Focus map on a field").selectOption(farmId);
    if (route === "auctions" && (await page.locator(".vision-commerce-list>section").count()) === 0) {
      await page.locator("select[name=farmId]").selectOption(farmId);
      await page.getByLabel("Crop", { exact: true }).fill("Review demonstration lot (simulation)");
      await page.getByLabel("Quantity (kg)", { exact: true }).fill("20");
      await page.getByLabel("Starting lot bid (INR)", { exact: true }).fill("100");
      const local = (value) =>
        new Date(value - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      await page.getByLabel("Local start time", { exact: true }).fill(local(Date.now() - 120000));
      await page.getByLabel("Local end time", { exact: true }).fill(local(Date.now() + 3600000));
      await page.getByRole("button", { name: "Schedule simulation", exact: true }).click();
      await page.getByRole("heading", { name: /Review demonstration lot/ }).waitFor();
    }
    if (route === "action-rooms") {
      await page.waitForFunction(() => !document.querySelector('main [role="status"] svg'));
      const room = page.locator('.vision-collaboration-grid [data-treatment="record"] button').first();
      if (await room.count()) await room.click();
      else {
        const create = page.locator(".vision-collaboration-grid details");
        if (!(await create.evaluate((element) => element.open))) await create.locator("summary").click();
        await page.getByLabel("Title", { exact: true }).fill("Review demonstration room");
        await page.getByLabel("Start time", { exact: true }).fill("2026-12-19T12:00");
        await page.getByRole("button", { name: "Create room", exact: true }).click();
        await page.getByRole("button", { name: "Review demonstration room", exact: true }).click();
      }
    }
    if (route === "loans") {
      for (const [label, value] of [
        ["Expected sale quantity (kg)", "1000"],
        ["Illustrative price (INR/kg)", "30"],
        ["Production expenses (INR)", "20000"],
        ["Transport and selling expenses (INR)", "2000"],
      ])
        await page.getByLabel(label, { exact: true }).fill(value);
      await page.getByRole("button", { name: "Calculate seasonal budget", exact: true }).click();
      await page.locator(".vision-scenario-chart").waitFor();
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.waitForFunction(() => !document.querySelector('main [role="status"] svg'));
    await page.waitForTimeout(150);
    await page.evaluate(() => window.scrollTo({ top: 0, left: 0, behavior: "instant" }));
    await page.waitForFunction(() => window.scrollY === 0);
    const target =
      route === "marketplace"
        ? page.locator("#paddy-arrivals")
        : page.getByRole("heading", { level: 1 }).first();
    if (limitedUntil > Date.now()) {
      console.log("Respecting observed HTTP429 Retry-After before populated capture");
      await page.waitForTimeout(limitedUntil - Date.now() + 1000);
      await page.reload();
      await page.waitForFunction(() => !document.querySelector('main [role="status"] svg'));
    }
    const box = await target.boundingBox();
    geometry.push({ route, width: 1280, primaryContentTop: Math.round(box.y) });
    console.log("Measured content position:", JSON.stringify(geometry.at(-1)));
    if (["dashboard", "marketplace"].includes(route)) {
      if (box.y >= 290) {
        console.log(
          "Placement diagnostics:",
          JSON.stringify({
            route,
            alerts: await page.getByRole("alert").allTextContents(),
            language: await page.locator("html").getAttribute("lang"),
          }),
        );
        await page.screenshot({
          path: path.join(root, "frontend/.next-e2e", `placement-failure-${route}.png`),
        });
      }
      assert.ok(box.y < 290, `${route}: useful content must appear in first290px; actual ${box.y}`);
    }
    if (route === "auctions") {
      const priorAudit = process.env.AGRISPHERE_BROWSER_AUDIT,
        priorDesign = process.env.AGRISPHERE_DESIGN_REVIEW;
      process.env.AGRISPHERE_BROWSER_AUDIT = "1";
      process.env.AGRISPHERE_DESIGN_REVIEW = "1";
      try {
        await auditLayout(page, name);
      } finally {
        if (priorAudit === undefined) delete process.env.AGRISPHERE_BROWSER_AUDIT;
        else process.env.AGRISPHERE_BROWSER_AUDIT = priorAudit;
        if (priorDesign === undefined) delete process.env.AGRISPHERE_DESIGN_REVIEW;
        else process.env.AGRISPHERE_DESIGN_REVIEW = priorDesign;
      }
    } else await auditLayout(page, name);
  }
  await respectBudget();
  await page.goto("http://localhost:3100/monitoring?farm=" + farmId);
  await page.getByRole("button", { name: "Satellite intelligence", exact: true }).click();
  await page.getByRole("button", { name: "Open satellite imagery", exact: true }).click();
  await page.getByLabel("Map sensor", { exact: true }).selectOption("sentinel-2");
  await page.getByLabel("Map layer", { exact: true }).selectOption("NDVI");
  await page
    .getByLabel("Saved acquisition", { exact: true })
    .selectOption(pairs[0].observation._id.toHexString());
  await page
    .getByLabel("Compare with an earlier acquisition", { exact: true })
    .selectOption(pairs[1].observation._id.toHexString());
  const images = page.locator(".vision-acquisition-maps img.leaflet-image-layer");
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll(".vision-acquisition-maps img.leaflet-image-layer")].length === 2 &&
      [...document.querySelectorAll(".vision-acquisition-maps img.leaflet-image-layer")].every(
        (image) => image.complete && image.naturalWidth > 0,
      ),
  );
  const evidence = [];
  for (let index = 0; index < 2; index++) {
    const url = await images.nth(index).getAttribute("src");
    assert.ok(url.includes(pairs[index].observation._id.toHexString()));
    const response = await readSavedImage(new URL(url, "http://localhost:3100").href);
    assert.equal(response.status(), 200);
    const bytes = await response.body();
    assert.deepEqual(bytes, Buffer.from(pairs[index].preview.layers.NDVI.buffer));
    evidence.push({
      acquiredAt: pairs[index].preview.metadata.acquired_at,
      provider: pairs[index].preview.metadata.provider,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      fixture: false,
    });
  }
  for (const language of process.env.AGRISPHERE_MASTER_FAST === "1" ? [] : ["en", "ta"]) {
    await page.getByRole("combobox", { name: /Display language|காட்சி மொழி/ }).selectOption(language);
    for (const dark of [false, true]) {
      if ((await page.evaluate(() => document.documentElement.classList.contains("dark"))) !== dark)
        await page.getByRole("button", { name: /Toggle color theme|வண்ணத் தோற்றத்தை மாற்றவும்/ }).click();
      for (const width of [320, 390, 768, 1024, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        const expand = page.getByRole("button", {
          name: /^Open full-screen maps$|^வரைபடங்களை முழுத்திரையில் திறக்கவும்$/,
        });
        await expand.press("Enter");
        await page.waitForFunction(() => document.fullscreenElement !== null);
        await page.evaluate(() => document.fullscreenElement.scrollTo({ top: 0, behavior: "instant" }));
        const firstMap = await page
          .getByRole("region", { name: /^Selected acquisition map$|^தேர்ந்தெடுத்த பதிவின் வரைபடம்$/ })
          .locator(".leaflet-container")
          .boundingBox();
        console.log(
          "Fullscreen map geometry:",
          JSON.stringify({ language, dark, viewportWidth: width, ...firstMap }),
        );
        if ([320, 390, 1280].includes(width))
          await page.screenshot({
            path: path.join(
              root,
              "frontend/.next-e2e",
              `premium-genuine-${language}-${dark ? "dark" : "light"}-${width}.png`,
            ),
          });
        assert.ok(firstMap.y < 405, "Fullscreen must show the map before45percent of the viewport");
        await page
          .getByRole("button", { name: /^Exit full-screen maps$|^முழுத்திரை வரைபடத்திலிருந்து வெளியேறுங்கள்$/ })
          .press("Enter");
        await page.waitForFunction(() => !document.fullscreenElement);
      }
    }
  }
  await page.getByRole("combobox", { name: /Display language|காட்சி மொழி/ }).selectOption("en");
  await page.getByLabel("Workspace detail").selectOption("farmer");
  await page.setViewportSize({ width: 390, height: 900 });
  await page.locator(".vision-acquisition-maps").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(root, "frontend/.next-e2e", "premium-genuine-farmer-mobile.png") });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByLabel("Workspace detail").selectOption("professional");
  if (process.env.AGRISPHERE_MASTER_REVIEW === "1") {
    const { masterReview } = await import("./master-review.mjs");
    await masterReview({ page, root });
  }
  const browser = page.context().browser();
  const videoDir = path.join(root, "frontend/.next-e2e/premium-short-recordings");
  const publicContext = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    recordVideo: { dir: videoDir, size: { width: 1280, height: 900 } },
    reducedMotion: "no-preference",
  });
  const story = await publicContext.newPage();
  await story.goto("http://localhost:3100/");
  for (const target of ["header", "#field-perspective", "#explore", ".vision-sustainability"]) {
    await story
      .locator(target)
      .first()
      .evaluate((element) => element.scrollIntoView({ behavior: "smooth", block: "start" }));
    await story.waitForTimeout(1600);
  }
  const storyVideo = story.video();
  await publicContext.close();
  await storyVideo.saveAs(path.join(videoDir, "landing-story.webm"));
  const authContext = await browser.newContext({
    storageState: await page.context().storageState(),
    viewport: { width: 1280, height: 900 },
    recordVideo: { dir: videoDir, size: { width: 1280, height: 900 } },
  });
  authContext.on("response", observeLimit);
  const work = await authContext.newPage();
  for (const route of ["/dashboard", "/marketplace", "/monitoring?farm=" + farmId]) {
    await work.goto("http://localhost:3100" + route);
    await work.getByRole("heading", { level: 1 }).first().waitFor();
    if (route === "/marketplace") {
      await work
        .locator("#paddy-arrivals")
        .evaluate((element) => element.scrollIntoView({ behavior: "smooth", block: "start" }));
      await work.waitForTimeout(1000);
      await work.getByLabel("Archived commodity").selectOption("tomato");
      await work.waitForTimeout(1200);
      await work.getByLabel("Archived market").selectOption({ index: 1 });
      await work.waitForTimeout(1200);
    }
    if (route.startsWith("/monitoring")) {
      await work.getByRole("button", { name: "Satellite intelligence", exact: true }).click();
      await work.getByRole("button", { name: "Open satellite imagery", exact: true }).click();
      await work.getByLabel("Map layer", { exact: true }).selectOption("NDVI");
      await work
        .getByLabel("Saved acquisition", { exact: true })
        .selectOption(pairs[0].observation._id.toHexString());
      await work
        .getByLabel("Compare with an earlier acquisition", { exact: true })
        .selectOption(pairs[1].observation._id.toHexString());
      await work.getByRole("button", { name: "Open full-screen maps", exact: true }).click();
    }
    await work.waitForTimeout(1400);
  }
  const workVideo = work.video();
  await authContext.close();
  await workVideo.saveAs(path.join(videoDir, "field-and-market-workflow.webm"));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByLabel("Workspace detail").selectOption("farmer");
  await respectBudget();
  const mobileContext = await browser.newContext({
    storageState: await page.context().storageState(),
    viewport: { width: 390, height: 900 },
    recordVideo: { dir: videoDir, size: { width: 390, height: 900 } },
  });
  const mobile = await mobileContext.newPage();
  mobile.on("response", observeLimit);
  await mobile.goto("http://localhost:3100/monitoring?farm=" + farmId);
  await mobile.getByRole("button", { name: "Satellite intelligence", exact: true }).click();
  let previewResponse = mobile.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith("/satellite/previews"),
  );
  await mobile.getByRole("button", { name: "Open satellite imagery", exact: true }).click();
  console.log("Mobile preview HTTP:", (await previewResponse).status());
  if (limitedUntil > Date.now()) {
    console.log("Respecting observed HTTP429 Retry-After before mobile recording");
    await mobile.waitForTimeout(limitedUntil - Date.now() + 1000);
    await mobile.reload();
    await mobile.getByRole("button", { name: "Satellite intelligence", exact: true }).click();
    previewResponse = mobile.waitForResponse((response) =>
      new URL(response.url()).pathname.endsWith("/satellite/previews"),
    );
    await mobile.getByRole("button", { name: "Open satellite imagery", exact: true }).click();
    assert.equal((await previewResponse).status(), 200);
  }
  if (!(await mobile.locator("#preview-layer").isVisible()))
    console.log("Mobile imagery state:", (await mobile.locator("main").innerText()).slice(-1600));
  await mobile.getByLabel("Map layer", { exact: true }).selectOption("NDVI");
  await mobile
    .getByLabel("Saved acquisition", { exact: true })
    .selectOption(pairs[0].observation._id.toHexString());
  await mobile
    .getByLabel("Compare with an earlier acquisition", { exact: true })
    .selectOption(pairs[1].observation._id.toHexString());
  await mobile
    .getByRole("combobox")
    .filter({ has: mobile.locator('option[value="ta"]') })
    .selectOption("ta");
  await mobile
    .locator(".vision-acquisition-maps")
    .evaluate((element) => element.scrollIntoView({ behavior: "smooth", block: "start" }));
  await mobile.waitForTimeout(1500);
  await mobile.getByRole("button", { name: "பெரிய வரைபடங்கள்", exact: true }).click();
  await mobile.waitForTimeout(1200);
  await mobile.getByRole("button", { name: "அருகருகே", exact: true }).click();
  await mobile.waitForTimeout(1200);
  const mobileVideo = mobile.video();
  await mobileContext.close();
  await mobileVideo.saveAs(path.join(videoDir, "tamil-mobile-comparison.webm"));
  await page.getByLabel("Workspace detail").selectOption("professional");
  await writeFile(
    path.join(root, "ai-service/.cache/premium-review-20261218/acceptance-evidence.json"),
    JSON.stringify(
      {
        geometry,
        genuineImages: evidence,
        notes: [
          "Original collector read only; copied to random isolated browser test database.",
          "Weather/soil service fixtures are not independent provider verification.",
          "Financial inputs are hypothetical educational examples; marketplace archive is the existing dated public-source dataset.",
        ],
      },
      null,
      2,
    ),
    "utf8",
  );
  console.log(
    "PASS populated workspaces, primary content placement, genuine Madurai bytes, bilingual/theme fullscreen comparison and farmer view",
  );
}
