// Runs against a fresh local Compose project and an isolated MongoDB volume.
const assert = require("node:assert/strict");
const { randomBytes, randomUUID } = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { readFileSync, mkdirSync } = require("node:fs");
const { createServer } = require("node:net");
const { resolve } = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { monitorEventLoopDelay } = require("node:perf_hooks");
const { io } = require("../../frontend/node_modules/socket.io-client");
const { chromium } = require("../../frontend/node_modules/playwright");

const root = resolve(__dirname, "../..");
const tag = process.argv[2];
assert.match(tag ?? "", /^acceptance-[a-z0-9]+(?:-[a-z0-9]+)*$/);
const mode = process.argv[3] || "acceptance";
assert.ok(
  [
    "acceptance",
    "benchmark",
    "paired-replay",
    "monitor-start",
    "monitor-update",
    "monitor-status",
    "monitor-stop",
  ].includes(mode),
);
const supplied = process.argv[4];
if (["monitor-update", "monitor-status", "monitor-stop"].includes(mode)) assert.match(supplied ?? "", /^[a-f0-9]{16}$/);
else assert.equal(supplied, undefined);
const suffix = supplied || randomBytes(8).toString("hex");
assert.match(suffix, /^[a-f0-9]{16}$/);
// A running monitor keeps the project prefix it was started with.
function monitorPrefix(id) {
  const names = spawnSync(
    "docker",
    ["ps", "-a", "--filter", "label=com.docker.compose.service=mongodb", "--format", "{{.Names}}"],
    { encoding: "utf8", timeout: 30000 },
  ).stdout;
  return names?.match(new RegExp("^([a-z]+)-monitor-" + id + "-mongodb-1$", "m"))?.[1] ?? "agrivision";
}
const prefix = supplied ? monitorPrefix(suffix) : "agrivision";
const project = prefix + (mode.startsWith("monitor-") ? "-monitor-" : "-acceptance-") + suffix;
const database = prefix + "_test_" + suffix;
const secret = () => randomBytes(32).toString("hex");
const env = { ...process.env, JWT_SECRET: secret(), INTELLIGENCE_API_KEY: secret() };
let composeInput;

function snapshot() {
  const code = [
    "const j=db.satellitecollections.findOne(); if(!j) quit(3);",
    "const rows=db.observations.find({farmId:j.farmId,sensor:j.sensor},{processedAt:1}).toArray();",
    "const matched=rows.find(r=>db.satellitepreviews.findOne({_id:r._id,farmId:j.farmId,processedAt:r.processedAt}));",
    "print(JSON.stringify({enabled:j.enabled,historyCompleted:j.historyCompleted,monitoringSince:j.monitoringSince,successfulDailyScans:j.successfulDailyScans||[],lastAttemptAt:j.lastAttemptAt,lastCatalogueAt:j.lastCatalogueAt,lastSuccess:j.lastSuccess,nextAt:j.nextAt,leaseUntil:j.leaseUntil||null,failures:j.failures,lastError:j.lastError,pending:j.pending.length,observations:rows.length,matchedPreview:!!matched}));",
  ].join("");
  const report = JSON.parse(compose("exec", "-T", "mongodb", "mongosh", "--quiet", database, "--eval", code));
  const required = ["frontend", "backend", "intelligence", "mongodb"];
  const ids = compose("ps", "-q", ...required)
    .split(/\s+/)
    .filter(Boolean);
  const running =
    ids.length === required.length
      ? docker(["inspect", "--format", "{{.State.Running}} {{.State.StartedAt}}", ...ids]).split(/\r?\n/)
      : [];
  const started = running.map((row) => (row.startsWith("true ") ? Date.parse(row.slice(5)) : NaN));
  const now = Date.now(),
    start = Date.parse(report.monitoringSince);
  const continuousStart = started.length === required.length ? Math.max(start, ...started) : NaN;
  const scans = report.successfulDailyScans
    .map(Date.parse)
    .filter((at) => at >= continuousStart && at <= now)
    .sort((a, b) => a - b);
  const hours = 3600000;
  const gaps = scans.map((at, index) => at - (index ? scans[index - 1] : continuousStart));
  console.log(
    JSON.stringify(
      {
        project,
        database,
        checkedAt: new Date(now),
        ...report,
        elapsedHours: Number.isFinite(start) ? Math.round(((now - start) / hours) * 100) / 100 : null,
        continuousSince: Number.isFinite(continuousStart) ? new Date(continuousStart) : null,
        continuousHours: Number.isFinite(continuousStart)
          ? Math.round(((now - continuousStart) / hours) * 100) / 100
          : null,
        continuousDailyScans: scans.map((at) => new Date(at)),
        sustainedEvidence:
          report.enabled &&
          report.historyCompleted &&
          now - continuousStart >= 72 * hours &&
          report.matchedPreview &&
          report.failures === 0 &&
          !report.lastError &&
          new Set(scans.map((at) => new Date(at).toISOString().slice(0, 10))).size >= 3 &&
          gaps.every((gap) => gap >= 0 && gap <= 30 * hours) &&
          now - scans.at(-1) <= 30 * hours,
      },
      null,
      2,
    ),
  );
}

function docker(args, input) {
  const result = spawnSync("docker", args, {
    cwd: root,
    env,
    input,
    encoding: "utf8",
    timeout: 125000,
  });
  // Compose and probe errors can involve credentials or recovery links.
  if (result.status !== 0)
    throw new Error(`Docker ${args[0]} failed (${result.error?.code ?? result.status})`);
  return result.stdout.trim();
}

function compose(...args) {
  return docker(["compose", "--project-directory", root, "-p", project, "-f", "-", ...args], composeInput);
}

async function repeatReadBenchmark(request, cookie, email) {
  const headers = { Cookie: cookie };
  const batch = async (concurrency, count) => {
    const latencies = [],
      errors = [];
    const eventLoop = monitorEventLoopDelay({ resolution: 5 });
    eventLoop.enable();
    await delay(6);
    const began = performance.now();
    try {
      await Promise.all(
        Array.from({ length: concurrency }, async (_, worker) => {
          const jobs = count / concurrency;
          for (let i = 0; i < jobs; i++) {
            const started = performance.now();
            try {
              const endpoint = (worker * jobs + i) % 2 ? "/api/farms" : "/api/users/me";
              const response = await request(endpoint, { headers });
              await response.arrayBuffer();
              if (response.status !== 200) errors.push(response.status);
            } catch (error) {
              errors.push(error.name);
            }
            latencies.push(performance.now() - started);
          }
        }),
      );
      const elapsed = (performance.now() - began) / 1000;
      latencies.sort((a, b) => a - b);
      const percentile = (p) => Math.round(latencies[Math.ceil(p * latencies.length) - 1]);
      return {
        concurrency,
        count,
        errors,
        requestsPerSecond: Math.round(count / elapsed),
        p50Ms: percentile(0.5),
        p95Ms: percentile(0.95),
        maxMs: percentile(1),
        clientLoopMaxMs: Math.round(eventLoop.max / 1e6),
      };
    } finally {
      eventLoop.disable();
    }
  };
  const dbReport = [
    "const user=db.users.findOne({email:" + JSON.stringify(email) + "});",
    "const report=(collection,predicate)=>{const s=collection.find(predicate).explain('executionStats').executionStats;return {keys:s.totalKeysExamined,docs:s.totalDocsExamined,returned:s.nReturned,ms:s.executionTimeMillis};};",
    "const c=db.serverStatus().connections;",
    "print(JSON.stringify({user:report(db.users,{_id:user._id}),farms:report(db.farms,{farmerId:user._id}),revokedMiss:report(db.revokedsessions,{_id:'a'.repeat(64)}),connections:{current:c.current,totalCreated:c.totalCreated}}));",
  ].join("");
  const diagnostics = () =>
    compose("exec", "-T", "mongodb", "mongosh", "--quiet", database, "--eval", dbReport);
  console.log("Before warm batches: " + diagnostics());
  console.log(
    "First authenticated profile/farm reads after registration: " + JSON.stringify(await batch(1, 2)),
  );
  for (const order of [
    [1, 4, 8],
    [4, 8, 1],
    [8, 1, 4],
  ]) {
    for (const concurrency of order) {
      const result = await batch(concurrency, 16);
      console.log("Controlled warm reads: " + JSON.stringify(result));
      assert.equal(result.errors.length, 0);
      await delay(300);
    }
  }
  console.log("After warm batches: " + diagnostics());
  console.log(
    docker([
      "stats",
      "--no-stream",
      "--format",
      "{{.Name}} {{.CPUPerc}} {{.MemUsage}}",
      ...compose("ps", "-q").split(/\s+/),
    ]),
  );
}

async function replayGenuinePair(origin, cookie, farmId) {
  // Public benchmark plot only. Read the original monitor and load a separate, temporary database.
  const monitor = "887e0f6e1271df7b";
  const source = monitorPrefix(monitor);
  const read = [
    "const pairs=[];",
    "for(const preview of db.satellitepreviews.find({'metadata.sensor':'sentinel-2','metadata.layers':'NDVI'}).sort({'metadata.acquired_at':-1}).limit(24).toArray()){",
    "const observation=db.observations.findOne({_id:preview._id,farmId:preview.farmId,processedAt:preview.processedAt});",
    "if(!observation||!preview.layers.NDVI||pairs.some(row=>row.preview.metadata.acquired_at.slice(0,10)===preview.metadata.acquired_at.slice(0,10)))continue;",
    "const farm=db.farms.findOne({_id:observation.farmId},{boundaries:1,location:1});",
    "pairs.push({observation,preview:{...preview,layers:{NDVI:preview.layers.NDVI},metadata:{...preview.metadata,layers:['NDVI']}},farm});",
    "if(pairs.length===2)break;",
    "} print(EJSON.stringify(pairs));",
  ].join("");
  const payload = docker([
    "exec",
    source + "-monitor-" + monitor + "-mongodb-1",
    "mongosh",
    "--quiet",
    source + "_test_" + monitor,
    "--eval",
    read,
  ]);
  const pairs = JSON.parse(payload);
  assert.equal(pairs.length, 2);
  assert.deepEqual(pairs[0].farm, pairs[1].farm);
  assert.deepEqual(pairs[0].preview.metadata.bounds, pairs[1].preview.metadata.bounds);
  assert.notEqual(pairs[0].preview.layers.NDVI.$binary.base64, pairs[1].preview.layers.NDVI.$binary.base64);
  const load = [
    "const farmId=ObjectId(" + JSON.stringify(farmId) + ");",
    "const rows=EJSON.parse(" + JSON.stringify(payload) + ");",
    "db.farms.updateOne({_id:farmId},{$set:{location:rows[0].farm.location,boundaries:rows[0].farm.boundaries}});",
    "for(const row of rows){db.observations.insertOne({...row.observation,farmId});db.satellitepreviews.insertOne({...row.preview,farmId});}",
  ].join("");
  compose("exec", "-T", "mongodb", "mongosh", "--quiet", database, "--eval", load);
  const folder = resolve(root, "frontend", ".next-e2e");
  mkdirSync(folder, { recursive: true });
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page
      .context()
      .addCookies([
        { name: cookie.split("=")[0], value: cookie.slice(cookie.indexOf("=") + 1), url: origin },
      ]);
    await page.goto(origin + "/monitoring?farm=" + farmId);
    await page.getByRole("button", { name: "Satellite intelligence", exact: true }).click();
    await page.getByRole("button", { name: "Open satellite imagery", exact: true }).click();
    await page.getByLabel("Map sensor", { exact: true }).selectOption("sentinel-2");
    await page.getByLabel("Map layer", { exact: true }).selectOption("NDVI");
    await page.getByLabel("Compare with an earlier acquisition", { exact: true }).selectOption({ index: 1 });
    const earlier = page.getByRole("region", { name: "Earlier acquisition map", exact: true });
    const later = page.getByRole("region", { name: "Selected acquisition map", exact: true });
    const table = page.getByRole("table", { name: "NDVI · Acquisition comparison" });
    for (const pair of pairs) {
      const metadata = pair.preview.metadata;
      const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(
        new Date(metadata.acquired_at),
      );
      const row = table.getByRole("row").filter({ hasText: date });
      await row.getByRole("cell", { name: metadata.provider, exact: true }).waitFor();
      await row.getByRole("cell", { name: String(metadata.resolution_m), exact: true }).waitFor();
      await row
        .getByRole("cell", {
          name: (metadata.indices.NDVI.valid_coverage * 100).toFixed(1) + "%",
          exact: true,
        })
        .waitFor();
    }
    await page
      .getByText(/Missing pixels are transparent/)
      .first()
      .waitFor();
    const overlay = later.locator(".leaflet-image-layer");
    const earlierOverlay = earlier.locator(".leaflet-image-layer");
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForFunction(
        () =>
          [...document.querySelectorAll("img.leaflet-image-layer")].filter(
            (img) => img.complete && img.naturalWidth > 0,
          ).length === 2,
      );
      await later.evaluate((node) =>
        window.scrollTo(0, node.getBoundingClientRect().top + window.scrollY - 74),
      );
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.screenshot({
        fullPage: width === 390,
        path: resolve(folder, "madurai-genuine-comparison-" + width + ".png"),
      });
    }
    for (const [index, image] of [overlay, earlierOverlay].entries()) {
      const source = await image.getAttribute("src");
      assert.ok(source.includes("/" + pairs[index].observation._id.$oid + "/NDVI?"));
      const served = await page.request.get(new URL(source, origin).href);
      assert.equal(served.status(), 200);
      assert.deepEqual(
        await served.body(),
        Buffer.from(pairs[index].preview.layers.NDVI.$binary.base64, "base64"),
      );
    }
    const siblingWidth = await earlierOverlay.evaluate((node) => node.getBoundingClientRect().width);
    const originalWidth = await overlay.evaluate((node) => node.getBoundingClientRect().width);
    await later.getByRole("button", { name: "Zoom out" }).click();
    await page.waitForFunction(
      ({ width }) =>
        [...document.querySelectorAll("img.leaflet-image-layer")][0]?.getBoundingClientRect().width < width,
      { width: originalWidth },
    );
    assert.equal(await earlierOverlay.evaluate((node) => node.getBoundingClientRect().width), siblingWidth);
    await page.getByText("Filter saved previews by acquisition date", { exact: true }).click();
    await page
      .getByLabel("Saved previews through (UTC)", { exact: true })
      .fill(pairs[1].preview.metadata.acquired_at.slice(0, 10));
    await page.getByRole("button", { name: "Apply saved date filter", exact: true }).click();
    await page
      .getByLabel("Saved acquisition", { exact: true })
      .locator("option")
      .filter({ hasText: pairs[1].preview.metadata.item_id })
      .waitFor({ state: "attached" });
    assert.equal(await page.getByLabel("Saved acquisition", { exact: true }).locator("option").count(), 1);
    console.log(
      "PASS genuine saved NDVI pair through authenticated browser at 390/1280 px with independent map zoom",
    );
  } finally {
    await browser.close();
  }
}

async function freePort() {
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", resolve);
  });
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  return port;
}

async function until(check, name) {
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      if (await check()) return;
    } catch {
      /* wait for readiness */
    }
    await delay(500);
  }
  throw new Error(name + " did not become ready");
}

function socketCheck(origin, cookie, transport, upgrade = false) {
  return new Promise((resolve, reject) => {
    const socket = io(origin, {
      transports: upgrade ? ["polling", "websocket"] : [transport],
      upgrade,
      forceNew: true,
      reconnection: false,
      timeout: 8000,
      extraHeaders: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
    });
    const expiry = setTimeout(() => finish(new Error("Socket.IO timeout: " + transport)), 10000);
    let authenticated = false;
    let upgraded = false;
    function finish(error) {
      clearTimeout(expiry);
      socket.disconnect();
      error ? reject(error) : resolve();
    }
    socket.on("connect_error", (error) =>
      finish(
        cookie || error.message !== "Authentication required"
          ? new Error("Unexpected Socket.IO authentication result")
          : undefined,
      ),
    );
    if (upgrade)
      socket.io.on("open", () =>
        socket.io.engine.once("upgrade", (value) => {
          upgraded = value.name === "websocket";
          if (authenticated && upgraded) finish();
        }),
      );
    socket.on("connect", () => {
      if (!cookie || (!upgrade && socket.io.engine.transport.name !== transport)) {
        return finish(new Error("Unexpected authenticated transport"));
      }
      authenticated = true;
      if (!upgrade || upgraded) finish();
    });
  });
}

async function main() {
  const port = await freePort();
  const origin = "http://127.0.0.1:" + port;
  composeInput = readFileSync(resolve(root, "backend/tests/compose.test.yaml"), "utf8")
    .replaceAll(":local", ":" + tag)
    .replaceAll("localhost:3300", "127.0.0.1:" + port)
    .replace("127.0.0.1:3300:3000", "127.0.0.1:" + port + ":3000")
    .replace("agrivision_container_test", database)
    .replace('EMAIL_ENABLED: "false"', 'EMAIL_ENABLED: "true"')
    .replace("EMAIL_MODE: smtp", "EMAIL_MODE: mailpit")
    .replace(
      "BACKEND_INTERNAL_URL: http://127.0.0.1:5000",
      "BACKEND_INTERNAL_URL: http://127.0.0.1:5000\n      DEBUG: next:start-server",
    )
    .replace(
      /\r?\nnetworks:/,
      "\n  mailpit:\n    restart: unless-stopped\n    image: axllent/mailpit:latest\n    network_mode: 'service:frontend'\n\nnetworks:",
    );
  assert.ok(composeInput.includes("/" + database));
  assert.ok(composeInput.includes("EMAIL_MODE: mailpit"));
  assert.ok(composeInput.includes("  mailpit:"));
  compose("config", "--quiet");
  if (mode === "monitor-status") return snapshot();
  if (mode === "monitor-update") {
    // Moves a running monitor to a new image tag. MongoDB and its evidence volume are left alone.
    compose("up", "-d", "--wait", "--wait-timeout", "110", "--pull", "never");
    return snapshot();
  }
  if (mode === "monitor-stop") {
    compose("stop", "--timeout", "70");
    console.log("Stopped only " + project + " and retained its evidence volume.");
    return;
  }
  const request = (path, options = {}) =>
    fetch(origin + path, { ...options, signal: AbortSignal.timeout(4000) });
  const email = "docker-" + suffix + "@example.test";
  console.log(`Starting isolated Compose project ${project}`);
  let retain = false;
  try {
    compose("up", "-d", "--wait", "--wait-timeout", "75", "--pull", "never");
    for (const service of ["frontend", "backend", "intelligence"]) {
      assert.notEqual(compose("exec", "-T", service, "id", "-u"), "0", service + " ran as root");
    }
    compose("exec", "-T", "intelligence", "python", "-m", "pip", "check");
    compose("exec", "-T", "backend", "npm", "ls", "--omit=dev", "--depth=0");
    compose(
      "exec",
      "-T",
      "backend",
      "node",
      "-e",
      [
        "const assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');",
        "const check=env=>spawnSync(process.execPath,['-e',\"require('./server')\"],{env:{...process.env,NODE_ENV:'production',...env},encoding:'utf8',timeout:4000});",
        "assert.match(check({APP_URL:'http://localhost',EMAIL_MODE:'smtp'}).stderr,/HTTPS app URL/);",
        "assert.match(check({APP_URL:'https://example.test',EMAIL_MODE:'smtp',INTELLIGENCE_API_KEY:''}).stderr,/internal intelligence authentication/);",
        "assert.equal(check({APP_URL:'https://example.test',EMAIL_MODE:'smtp',EMAIL_ENABLED:'false'}).status,0);",
      ].join("\n"),
    );
    await until(async () => (await request("/api/users/me")).status === 401, "Frontend API proxy");
    assert.equal((await request("/login")).status, 200);
    const health = compose(
      "exec",
      "-T",
      "backend",
      "node",
      "-e",
      "fetch('http://127.0.0.1:5000/health').then(async r=>{if(!r.ok)process.exitCode=1;console.log((await r.json()).database);})",
    );
    assert.equal(health, "connected");
    compose(
      "exec",
      "-T",
      "intelligence",
      "python",
      "-c",
      [
        "import os, urllib.request, urllib.error",
        "base='http://127.0.0.1:8000'",
        "assert urllib.request.urlopen(base+'/health',timeout=4).status==200",
        "try: urllib.request.urlopen(base+'/yield-domain',timeout=4)",
        "except urllib.error.HTTPError as error: assert error.code==403",
        "else: raise AssertionError('Unsigned access admitted')",
        "signed=urllib.request.Request(base+'/yield-domain',headers={'X-Intelligence-Key':os.environ['INTELLIGENCE_API_KEY']})",
        "assert urllib.request.urlopen(signed,timeout=4).status==200",
      ].join("\n"),
    );
    const created = await request("/api/users/register", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Docker fixture", email, password: secret(), role: "farmer" }),
    });
    assert.equal(created.status, 201);
    assert.match(created.headers.get("set-cookie"), /HttpOnly/i);
    assert.match(created.headers.get("set-cookie"), /SameSite=Strict/i);
    const cookie = created.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const profile = async () => {
      const began = performance.now();
      const response = await request("/api/users/me", { headers: { Cookie: cookie } });
      assert.equal(response.status, 200);
      assert.ok((await response.json()).data.email === email, "Test profile was not preserved");
      return Math.round(performance.now() - began);
    };
    if (mode !== "benchmark") {
      console.log("Authenticated profile through the local proxy: " + (await profile()) + " ms");
      assert.equal(
        (
          await request("/api/users/profile", {
            method: "PATCH",
            headers: {
              Cookie: cookie,
              Origin: "http://untrusted.example",
              "Content-Type": "application/json",
            },
            body: '{"name":"Should be rejected"}',
          })
        ).status,
        403,
      );
    }
    const farmInput = {
      farmName: "Docker spatial field",
      cropType: "Rice",
      district: "Madurai",
      location: { lng: 78.101, lat: 9.911 },
      boundaries: [
        [78.1, 9.91],
        [78.102, 9.91],
        [78.102, 9.912],
        [78.1, 9.912],
      ],
    };
    const farmResponse = await request("/api/farms/add", {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(farmInput),
    });
    assert.equal(farmResponse.status, 201);
    const farmId = (await farmResponse.json()).data._id;
    if (mode === "benchmark") return await repeatReadBenchmark(request, cookie, email);
    if (mode === "paired-replay") return await replayGenuinePair(origin, cookie, farmId);
    if (mode === "monitor-start") {
      const enrolled = await request("/api/intelligence/" + farmId + "/satellite/collection", {
        method: "PUT",
        headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: true, sensor: "sentinel-2" }),
      });
      assert.equal(enrolled.status, 200);
      retain = true;
      console.log("Public test plot enrolled at " + new Date().toISOString() + " on " + origin);
      for (const action of ["monitor-status", "monitor-stop"])
        console.log("node backend/scripts/verify-compose.js " + tag + " " + action + " " + suffix);
      return;
    }
    if (process.env.AGRIVISION_DOCKER_CROP_HISTORY === "1") {
      const dayAgo = (days) => new Date(Date.now() + 19800000 - days * 86400000).toISOString().slice(0, 10);
      const cropPath = "/api/intelligence/" + farmId;
      const profile = await request(cropPath + "/crop-profile", {
        method: "PUT",
        headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          plantingDate: dayAgo(30),
          stageDurations: [20, 20, 20, 20],
          floodedRiceReference: true,
        }),
      });
      assert.equal(profile.status, 200);
      const query = new URLSearchParams({ start_date: dayAgo(16), end_date: dayAgo(10) });
      assert.equal((await request(cropPath + "/crop-water?" + query)).status, 401);
      const started = performance.now();
      const response = await fetch(origin + cropPath + "/crop-water?" + query, {
        headers: { Cookie: cookie },
        signal: AbortSignal.timeout(35000),
      });
      assert.equal(response.status, 200);
      const live = (await response.json()).data;
      console.log(
        "Public test plot crop history: " +
          JSON.stringify({
            elapsedMs: Math.round(performance.now() - started),
            status: live.status,
            reason: live.reason,
            period: live.period_kind,
            start: live.period_start,
            end: live.period_end,
            days: live.covered_days,
            rainMm: live.rainfall_mm,
            cropEtMm: live.crop_et_mm,
            retrievedAt: live.weather_retrieved_at,
            cacheHit: live.weather_cache_hit,
          }),
      );
      assert.equal(live.status, "available");
      assert.equal(live.period_kind, "archive");
      assert.equal(live.calendar_timezone, "Asia/Kolkata");
      assert.equal(live.covered_days, 7);
    }
    if (process.env.AGRIVISION_DOCKER_LIVE === "1") {
      const started = performance.now();
      const response = await fetch(origin + "/api/intelligence/" + farmId + "/assessment", {
        headers: { Cookie: cookie },
        signal: AbortSignal.timeout(35000),
      });
      assert.equal(response.status, 200);
      const live = (await response.json()).data;
      console.log(
        "Bounded real-provider assessment at the public test plot: " +
          JSON.stringify({
            elapsedMs: Math.round(performance.now() - started),
            assessment: live.status,
            sources: Object.fromEntries(
              Object.entries(live.sources || {}).map(([name, item]) => [name, item.status]),
            ),
          }),
      );
    }
    const png =
      "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nGNgAAKeKPP/DOIzlP6bi/P8BwAeGATGiFr/QgAAAABJRU5ErkJggg==";
    const seedSpatial = [
      "const mongoose=require('mongoose'),assert=require('node:assert/strict'),{createServer}=require('node:http');",
      "const {layerNames,processSatellite}=require('./services/satelliteObservations');",
      "const Collection=require('./models/SatelliteCollection');",
      "const [farmId,png]=process.argv.slice(1); const at=new Date(Date.now()-86400000).toISOString();",
      "const sample={mean:.2,median:.2,min:.2,max:.2,valid_pixels:3,valid_coverage:.8};",
      "const item='compose-spatial-fixture', dates={start_date:at.slice(0,10),end_date:at.slice(0,10)};",
      "const fixture={status:'available',sensor:'sentinel-2',item_id:item,provider:'Compose fixture',acquired_at:at,processed_at:at,resolution_m:20,valid_coverage:.8,quality_flags:[],",
      "collection:'sentinel-2-c1-l2a',processing_method:'sentinel-c1-nearest-v3',",
      "indices:Object.fromEntries(layerNames.slice(1,-1).map(layer=>[layer,sample])),spatial:{version:'web-mercator-nearest-v1',crs:'EPSG:32644',",
      "display_crs:'EPSG:3857',affine:[20,0,500000,0,-20,1100000],bounds:[78.1,9.91,78.102,9.912],width:2,height:2,source_width:2,source_height:2,",
      "native_band_m:{red:10,green:10,blue:10,nir:10,swir16:20},layers:Object.fromEntries(layerNames.map(layer=>[layer,png]))}};",
      "const local=createServer((req,res)=>{req.resume();res.end(JSON.stringify(fixture));});",
      "assert.match(new URL(process.env.MONGO_URI).pathname,/^\\/agrivision_test_[a-f0-9]{16}$/);",
      "(async()=>{await mongoose.connect(process.env.MONGO_URI); try{",
      "await new Promise(resolve=>local.listen(0,'127.0.0.1',resolve)); process.env.INTELLIGENCE_URL='http://127.0.0.1:'+local.address().port;",
      "const farm=await require('./models/Farm').findById(farmId);",
      "await processSatellite(farm,{...dates,item_id:item,sensor:fixture.sensor},{requirePreview:true});",
      "await Collection.create({farmId,sensor:fixture.sensor,collectionVersion:fixture.collection,pending:[item],window:dates,enabled:true,nextAt:new Date(),historyCompleted:true});",
      "}finally{local.close();await mongoose.disconnect();}})().catch(e=>{console.error(e.name);process.exitCode=1;});",
    ].join("\n");
    compose("exec", "-T", "backend", "node", "-e", seedSpatial, farmId, png);
    const previewPath = "/api/intelligence/" + farmId + "/satellite/previews";
    const twinPath = "/api/intelligence/" + farmId + "/twin";
    const noteId = randomUUID();
    const twinNote = await request(twinPath + "/notes", {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ id: noteId, kind: "field", text: "Isolated persistence fixture" }),
    });
    assert.equal(twinNote.status, 200);
    assert.equal((await twinNote.json()).data.notes[0].id, noteId);
    const list = await request(previewPath, { headers: { Cookie: cookie } });
    assert.equal(list.status, 200);
    const [preview] = (await list.json()).data;
    assert.ok(preview);
    const imagePath = previewPath + "/" + preview.id + "/NDVI";
    const verifyImage = async () => {
      const result = await request(imagePath, { headers: { Cookie: cookie } });
      assert.equal(result.status, 200);
      assert.equal(Buffer.from(await result.arrayBuffer()).toString("base64"), png);
    };
    await verifyImage();
    assert.equal((await request(imagePath)).status, 401);
    const outsider = await request("/api/users/register", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Other Docker fixture",
        email: "other-" + email,
        password: secret(),
        role: "farmer",
      }),
    });
    assert.equal(outsider.status, 201);
    assert.equal(
      (await request(imagePath, { headers: { Cookie: outsider.headers.get("set-cookie").split(";")[0] } }))
        .status,
      404,
    );
    await socketCheck(origin, null, "polling");
    await socketCheck(origin, cookie, "polling");
    await socketCheck(origin, cookie, "websocket", true);
    console.log("PASS health, proxy, signed science and authenticated polling-to-WebSocket upgrade");
    const ids = compose("ps", "-q").split(/\s+/);
    console.log("Resource sample after smoke requests (CPU, memory):");
    console.log(docker(["stats", "--no-stream", "--format", "{{.Name}} {{.CPUPerc}} {{.MemUsage}}", ...ids]));
    for (const concurrency of [1, 4, 8]) {
      const latencies = [];
      const loadStart = performance.now();
      const responses = await Promise.all(
        Array.from({ length: concurrency }, async () => {
          const statuses = [];
          for (let i = 0; i < 24 / concurrency; i++) {
            const start = performance.now();
            const response = await request(i % 2 === 0 ? "/api/users/me" : "/api/farms", {
              headers: { Cookie: cookie },
            });
            await response.arrayBuffer();
            latencies.push(performance.now() - start);
            statuses.push(response.status);
          }
          return statuses;
        }),
      );
      const seconds = (performance.now() - loadStart) / 1000;
      const statuses = responses.flat(),
        errors = statuses.filter((status) => status !== 200).length;
      const sorted = latencies.sort((a, b) => a - b);
      const percentile = (quantile) => Math.round(sorted[Math.ceil(sorted.length * quantile) - 1]);
      console.log(
        "Bounded authenticated reads: " +
          JSON.stringify({
            concurrency,
            requests: statuses.length,
            errors,
            requestsPerSecond: Math.round(statuses.length / seconds),
            p50Ms: percentile(0.5),
            p95Ms: percentile(0.95),
            maxMs: percentile(1),
          }),
      );
      assert.equal(errors, 0);
    }

    compose("stop", "--timeout", "70", "backend");
    assert.equal(
      docker(["inspect", "--format", "{{.State.ExitCode}}", compose("ps", "-aq", "backend")]),
      "0",
    );
    const queueVerification = [
      "const assert=require('node:assert/strict'); const mongoose=require('mongoose');",
      "const {queueRecovery}=require('./services/recoveryOutbox'); const {createToken}=require('./services/tokenService');",
      "assert.ok(new URL(process.env.MONGO_URI).pathname.startsWith('/agrivision_test_'));",
      "(async()=>{await mongoose.connect(process.env.MONGO_URI);try{const user=await require('./models/User').findOne({email:process.argv[1]});",
      "assert.ok(await queueRecovery(user,'verification',createToken(30)));",
      "}finally{await mongoose.disconnect();}})().catch(()=>{process.exitCode=1;});",
    ].join("\n");
    compose("run", "--rm", "-T", "--no-deps", "backend", "node", "-e", queueVerification, email);
    const restored = database + "_restore";
    const archive = "/tmp/" + database + ".archive.gz";
    compose(
      "exec",
      "-T",
      "mongodb",
      "mongodump",
      "--quiet",
      "--db",
      database,
      "--gzip",
      "--archive=" + archive,
    );
    compose(
      "exec",
      "-T",
      "mongodb",
      "mongorestore",
      "--quiet",
      "--gzip",
      "--archive=" + archive,
      "--nsInclude",
      database + ".*",
      "--nsFrom",
      database + ".*",
      "--nsTo",
      restored + ".*",
    );
    const compare = [
      "const a=db.getSiblingDB(" +
        JSON.stringify(database) +
        "),b=db.getSiblingDB(" +
        JSON.stringify(restored) +
        ");",
      "const names=a.getCollectionNames().sort(), other=b.getCollectionNames().sort();",
      "if(JSON.stringify(names)!==JSON.stringify(other)||names.length<3) quit(5);",
      "for(const name of names){const x=a.getCollection(name),y=b.getCollection(name);",
      "if(EJSON.stringify(x.find().sort({_id:1}).toArray())!==EJSON.stringify(y.find().sort({_id:1}).toArray())) quit(6);",
      "const indexes=c=>c.getIndexes().sort((u,v)=>u.name.localeCompare(v.name));",
      "if(EJSON.stringify(indexes(x))!==EJSON.stringify(indexes(y))) quit(7);}",
      "print('PASS compressed MongoDB backup and isolated restore across '+names.length+' collections with matching documents and indexes');",
    ].join("");
    console.log(compose("exec", "-T", "mongodb", "mongosh", "--quiet", database, "--eval", compare));
    compose("stop", "--timeout", "70", "mongodb");
    compose("up", "-d", "--wait", "--wait-timeout", "75", "--pull", "never");
    await until(async () => {
      await profile();
      return true;
    }, "Persisted cookie and account");
    const twinStart = performance.now();
    const savedTwin = await request(twinPath, { headers: { Cookie: cookie } });
    assert.equal(savedTwin.status, 200);
    assert.equal((await savedTwin.json()).data.notes[0].id, noteId);
    console.log(
      "PASS private farm twin note after restart in " + Math.round(performance.now() - twinStart) + " ms",
    );
    await verifyImage();
    const collectorCheck = [
      "const mongoose=require('mongoose'),assert=require('node:assert/strict');",
      "const Collection=require('./models/SatelliteCollection');",
      "(async()=>{await mongoose.connect(process.env.MONGO_URI);try{",
      "const query={farmId:process.argv[1]};",
      "if((await Collection.findOne(query)).pending.length) await require('./services/satelliteCollection').collectNext();",
      "const job=await Collection.findOne(query); assert.equal(job.pending.length,0); assert.equal(job.totalProcessed,1);",
      "}finally{await mongoose.disconnect();}})().catch(e=>{console.error(e.name);process.exitCode=1;});",
    ].join("\n");
    await until(() => {
      compose("exec", "-T", "backend", "node", "-e", collectorCheck, farmId);
      return true;
    }, "Collector checkpoint");
    console.log("PASS private fixture PNG, persisted layers after MongoDB restart, and collector checkpoint");
    const jobDelivered = [
      "const mongoose=require('mongoose');",
      "(async()=>{await mongoose.connect(process.env.MONGO_URI);try{",
      "const user=await require('./models/User').findOne({email:process.argv[1]}).select('+mailOutbox');",
      "const job=user.mailOutbox.verification; if(job.status!=='sent'||job.attempts!==1||job.encrypted)process.exitCode=1;",
      "}finally{await mongoose.disconnect();}})().catch(()=>{process.exitCode=1;});",
    ].join("\n");
    await until(() => {
      compose("exec", "-T", "backend", "node", "-e", jobDelivered, email);
      return true;
    }, "Recovery worker");
    console.log(
      "PASS MongoDB stop/start persistence, graceful backend exit and pending recovery delivery to isolated Mailpit",
    );

    const browser = await chromium.launch({ channel: "msedge", headless: true });
    try {
      const page = await browser.newPage();
      await page
        .context()
        .addCookies([
          { name: cookie.split("=")[0], value: cookie.slice(cookie.indexOf("=") + 1), url: origin },
        ]);
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(origin + "/monitoring");
        await page.locator("select[name=monitoringFarm]").selectOption({ label: farmInput.farmName });
        assert.ok(await page.getByRole("heading", { level: 1 }).isVisible());
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      }
    } finally {
      await browser.close();
    }
    console.log("PASS container-served authenticated Monitoring at 390 and 1280 px in Edge");

    compose("stop", "--timeout", "70");
    const exits = docker(["inspect", "--format", "{{.Name}} {{.State.ExitCode}}", ...ids]);
    console.log("Shutdown exit codes:\n" + exits);
    const expected = { backend: "0", frontend: "143", intelligence: "143", mongodb: "0", mailpit: "0" };
    for (const [service, status] of Object.entries(expected)) {
      assert.ok(exits.includes(`/${project}-${service}-1 ${status}`), "Unexpected shutdown exit: " + service);
    }
    // Both runtimes deliberately return SIGTERM's status after cleanup.
    assert.match(compose("logs", "--no-color", "frontend"), /start-server process cleanup finished/);
    assert.match(compose("logs", "--no-color", "intelligence"), /Application shutdown complete/);
    console.log("PASS graceful shutdown of all isolated services");
  } finally {
    // Exact random project name and its newly created volume only.
    if (!retain) {
      compose("down", "--volumes", "--timeout", "70");
      console.log("Removed isolated acceptance stack " + project);
    }
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
