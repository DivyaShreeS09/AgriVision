import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { randomBytes, createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import mongoose from "../../backend/node_modules/mongoose/index.js";

const name = "agrisphere_test_" + randomBytes(8).toString("hex");
const mongo = "mongodb://127.0.0.1:27017/" + name;
const origin = "http://localhost:3100";
const backend = "http://127.0.0.1:5101";
const secret = randomBytes(32).toString("hex");
const scienceKey = randomBytes(32).toString("hex");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const children = [];
const acquisition = {
  item_id: "edge-test-item",
  sensor: "sentinel-2",
  acquired_at: "2025-02-10T09:00:00Z",
  scene_cloud_percent: 12,
  provider: "Deterministic browser fixture",
};
const stats = { mean: 0.3, median: 0.3, min: 0.2, max: 0.4, valid_pixels: 24, valid_coverage: 0.8 };
const fixturePng =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nGNgAAKeKPP/DOIzlP6bi/P8BwAeGATGiFr/QgAAAABJRU5ErkJggg==";
const indexed = {
  ...acquisition,
  processed_at: "2025-02-10T09:05:00Z",
  status: "available",
  resolution_m: 20,
  valid_coverage: 0.8,
  quality_flags: [],
  collection: "sentinel-2-c1-l2a",
  processing_method: "sentinel-c1-nearest-v3",
  coverage_detail: {
    field_pixels: 30,
    clear_pixel_coverage: 0.8,
    rgb_valid_coverage: 0.8,
    common_band_coverage: 0.8,
  },
  indices: Object.fromEntries(["NDVI", "NDWI", "NDMI", "NDBI", "EVI", "SAVI"].map((key) => [key, stats])),
  spatial: {
    version: "web-mercator-nearest-v1",
    crs: "EPSG:32644",
    display_crs: "EPSG:3857",
    affine: [20, 0, 500000, 0, -20, 1100000],
    bounds: [78.1, 9.91, 78.102, 9.912],
    width: 2,
    height: 2,
    source_width: 10,
    source_height: 10,
    native_band_m: { red: 10, green: 10, blue: 10, nir: 10, swir16: 20 },
    layers: Object.fromEntries(
      ["RGB", "NDVI", "NDMI", "NDWI", "NDBI", "EVI", "SAVI", "QUALITY"].map((key) => [key, fixturePng]),
    ),
  },
};
const secondAcquisition = {
  ...acquisition,
  item_id: "edge-second-item",
  acquired_at: "2025-02-08T09:00:00Z",
};
const riceRow = {
  state: "Tamil Nadu",
  district: "Madurai",
  market: "Fixture market",
  commodity: "Rice",
  variety: "Common",
  grade: "FAQ",
  observed_date: "2025-02-10",
  min_price: 2000,
  modal_price: 2400,
  max_price: 2700,
};
const provenance = {
  source: "Deterministic wholesale fixture",
  source_url: "https://example.test/markets",
  license: "Test fixtures only",
  attribution: "Synthetic data for browser assertions",
  source_version: "browser-test-v1",
  provider_retrieved_at: "2025-02-11T00:00:00Z",
};
let commodityOutage = false;
const rasterRequests = [];
const smallFieldPath = process.env.AGRISPHERE_SMALL_FIELD_SAMPLE;
const riceResearch = process.env.AGRISPHERE_BROWSER_FOCUS === "rice-research";
const scienceFixtures = {
  "/rainfall-context": {
    status: "available",
    model: "ERA5",
    source: "Fixture reanalysis",
    end_date: "2025-02-28",
    recent_provenance: { retrieved_at: "2025-03-07T00:00:00Z", cache_hit: false },
    reference_provenance: { retrieved_at: "2025-03-01T00:00:00Z", cache_hit: true },
    windows: [
      {
        status: "available",
        months: 1,
        start_date: "2025-02-01",
        precipitation_mm: 10,
        reference_median_mm: 21,
        percentile: 15,
        reference_samples: 30,
      },
      {
        status: "available",
        months: 3,
        start_date: "2024-12-01",
        precipitation_mm: 28,
        reference_median_mm: 52,
        percentile: 20,
        reference_samples: 30,
        median_difference_mm: -24,
      },
      { status: "unavailable", months: 6, start_date: "2024-09-01", reference_samples: 29 },
    ],
  },
  "/satellite/search": { status: "available", observations: [acquisition, secondAcquisition] },
  "/weather": {
    status: "available",
    source: "Fixture weather",
    data: {
      daily: {
        time: ["2025-02-10"],
        temperature_2m_min: [20],
        temperature_2m_max: [28],
        precipitation_sum: [8],
        et0_fao_evapotranspiration: [4],
      },
    },
  },
  "/soil": {
    status: "available",
    source: "Fixture soil",
    resolution_m: 250,
    texture: { status: "available", class: "loam" },
    properties: [{ property: "phh2o", depth: "0-5cm", unit: "pH", mean: 6.3, "Q0.05": 5.1, "Q0.95": 7 }],
  },
  "/climate-comparison": {
    status: "available",
    source: "ERA5 browser fixture",
    model: "ERA5",
    nominal_grid_degrees: 0.25,
    current_period: {
      start: "2025-02-01",
      end: "2025-02-28",
      rain_mm: 8,
      rain_minus_et0_mm: -20,
      temperature: { mean_daily_min_c: 20, mean_daily_max_c: 28 },
      retrieved_at: "2025-03-01T00:00:00Z",
      cache_hit: true,
    },
    comparison_period: { start: "2020-02-01", end: "2020-02-28", rain_mm: 10, rain_minus_et0_mm: -18 },
    rainfall_shortfall_mm: 2,
  },
  "/yield-domain": {
    status: "available",
    prediction_year: 2014,
    source: "https://data.gov.in/",
    license: "Fixture license",
    combinations: [{ state: "Tamil Nadu", district: "Madurai", crop: "Rice", season: "Whole Year" }],
  },
  "/predict-yield": {
    status: "available",
    yield_kg_ha: 3200,
    predicted_yield_kg: 9600,
    model_version: "browser-test-fixture",
  },
};
const science = createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  let data = scienceFixtures[url.pathname];
  if (url.pathname === "/satellite/search" && process.env.AGRISPHERE_BROWSER_FOCUS === "farm-diary") {
    data = { status: "available", observations: [{ ...acquisition, acquired_at: "2025-11-03T09:00:00Z" }] };
  } else if (url.pathname === "/rice-research" && riceResearch) {
    const verified = spawnSync(
      path.join(root, "ai-service", ".venv", "Scripts", "python.exe"),
      [
        "-c",
        "import json,sys; from rice_research import demonstration; print(json.dumps(demonstration(int(sys.argv[1]), enabled=True)))",
        url.searchParams.get("index"),
      ],
      { cwd: path.join(root, "ai-service"), encoding: "utf8", timeout: 5000 },
    );
    if (verified.status === 0) data = JSON.parse(verified.stdout);
  } else if (
    url.pathname === "/commodity" &&
    url.searchParams.get("check_coverage") === "true" &&
    process.env.AGRISPHERE_BROWSER_FOCUS === "rice-coverage"
  ) {
    data = {
      status: "unavailable",
      reason: "No reported prices matched the requested market filters.",
      coverage: {
        status: "checked",
        reports_checked: 42,
        markets_checked: 2,
        latest_report_date: "2025-02-10",
      },
    };
  } else if (url.pathname === "/commodity" && !commodityOutage) {
    const offset = Number(url.searchParams.get("offset") || 0);
    // A rice field asks for unmilled paddy, so the price source answers with the product it was asked for.
    const commodityRow = {
      ...riceRow,
      commodity: url.searchParams.get("crop") === "Paddy(Common)" ? "Paddy(Common)" : "Rice",
    };
    const row =
      process.env.AGRISPHERE_BROWSER_FOCUS === "farm-twin" &&
      url.searchParams.get("check_coverage") === "true"
        ? { ...commodityRow, observed_date: new Date(Date.now() + 19800000).toISOString().slice(0, 10) }
        : commodityRow;
    data = {
      status: "available",
      unit: "INR/quintal",
      ...provenance,
      next_offset: offset ? null : 1,
      truncated: false,
      records: offset
        ? [{ ...commodityRow, observed_date: "2025-02-08", modal_price: 2300 }]
        : [row, { ...row, market: "Second market", modal_price: 2500 }],
    };
  } else if (url.pathname === "/commodity/catalogue" && !commodityOutage) {
    data = { status: "available", ...provenance, commodities: ["Rice", "Maize"] };
  } else if (url.pathname === "/field-photo/inspect") {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks));
    const image = Buffer.from(body.image_base64, "base64");
    if (image.equals(Buffer.from(fixturePng, "base64")) && body.media_type === "image/png")
      data = {
        status: "available",
        sha256: createHash("sha256").update(image).digest("hex"),
        width: 2,
        height: 2,
        media_type: "image/png",
      };
  } else if (url.pathname === "/crop-weather-history") {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const { start_date, end_date } = JSON.parse(Buffer.concat(chunks));
    const length = 1 + (Date.parse(end_date) - Date.parse(start_date)) / 86400000;
    data = {
      status: "available",
      kind: "modeled_reanalysis",
      period_kind: "archive",
      calendar_timezone: "Asia/Kolkata",
      source: "Fixture ERA5",
      retrieved_at: "2025-03-01T00:00:00Z",
      cache_hit: true,
      data: {
        daily: {
          time: Array.from({ length }, (_, i) =>
            new Date(Date.parse(start_date) + i * 86400000).toISOString().slice(0, 10),
          ),
          precipitation_sum: Array(length).fill(2),
          et0_fao_evapotranspiration: Array(length).fill(4),
        },
      },
    };
  } else if (url.pathname === "/weather") {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks));
    if (body.start_date) {
      const start = Date.parse(body.start_date);
      const length = 1 + (Date.parse(body.end_date) - start) / 86400000;
      const time = Array.from({ length }, (_, i) =>
        new Date(start + i * 86400000).toISOString().slice(0, 10),
      );
      data = {
        status: "available",
        source: "Fixture archive weather",
        period_kind: "archive",
        calendar_timezone: "UTC",
        data: {
          daily: {
            time,
            temperature_2m_min: time.map(() => 20),
            temperature_2m_max: time.map(() => 28),
            precipitation_sum: time.map(() => 8),
            et0_fao_evapotranspiration: time.map(() => 4),
          },
          hourly: {
            time: [time[0] + "T00:00", time.at(-1) + "T00:00"],
            wind_speed_10m: [4.5, 7],
            soil_moisture_0_to_7cm: [0, null],
          },
          hourly_units: { wind_speed_10m: "km/h", soil_moisture_0_to_7cm: "m³/m³" },
        },
      };
    } else {
      const now = new Date();
      const local = new Date(+now + 19800000).toISOString();
      const today = Date.parse(local.slice(0, 10));
      data = {
        status: "available",
        source: "Fixture weather",
        period_kind: "forecast",
        calendar_timezone: "Asia/Kolkata",
        retrieved_at: now.toISOString(),
        cache_hit: true,
        cache_age_seconds: 120,
        data: {
          current: { time: local.slice(0, 16), temperature_2m: 27, relative_humidity_2m: 91 },
          daily: {
            time: Array.from({ length: 7 }, (_, i) =>
              new Date(today + i * 86400000).toISOString().slice(0, 10),
            ),
            temperature_2m_min: Array(7).fill(20),
            temperature_2m_max: Array(7).fill(28),
            precipitation_sum: Array(7).fill(2),
            et0_fao_evapotranspiration: Array(7).fill(4),
          },
        },
      };
    }
  } else if (url.pathname === "/satellite/process") {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks));
    const scene = [acquisition, secondAcquisition].find((item) => item.item_id === body.item_id);
    if (scene) {
      rasterRequests.push(scene.item_id);
      data = { ...indexed, ...scene };
      if (process.env.AGRISPHERE_BROWSER_FOCUS === "session-two")
        data = {
          ...data,
          spatial: {
            ...indexed.spatial,
            layers: { ...indexed.spatial.layers, NDVI_DEVIATION: fixturePng, NDVI_ZONES: fixturePng },
            within_field: {
              method: "observed-field-tertiles-v1",
              valid_pixels: 24,
              median_ndvi: 0.3,
              breaks: [0.25, 0.35],
              status: "available",
              groups: [1, 2, 3].map((rank) => ({ rank, pixels: 8, valid_raster_area_ha: 0.32 })),
              interpretation: "Controlled browser fixture only; not validated management prescriptions",
            },
          },
        };
      if (process.env.AGRISPHERE_BROWSER_FOCUS === "farm-diary") {
        const ring = body.geometry.coordinates[0],
          xs = ring.map((p) => p[0]),
          ys = ring.map((p) => p[1]);
        data = {
          ...data,
          acquired_at: "2025-11-03T09:00:00Z",
          processed_at: "2025-11-03T09:05:00Z",
          spatial: {
            ...indexed.spatial,
            bounds: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
          },
        };
      }
    } else if (smallFieldPath) {
      const sample = JSON.parse(await readFile(smallFieldPath, "utf8"));
      if (sample.result.item_id === body.item_id) data = sample.result;
    }
  }
  request.resume();
  response.writeHead(data ? 200 : 503, { "Content-Type": "application/json" });
  response.end(JSON.stringify(data || { status: "unavailable", reason: "Fixture provider unavailable" }));
});

async function clickResponse(page, name, suffix, status = 200, method) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith(suffix) &&
        (!method || response.request().method() === method),
    ),
    page.getByRole("button", { name, exact: true }).click(),
  ]);
  assert.equal(response.status(), status, name);
  return (await response.json()).data;
}

async function waitForGlobalQuota(response, needed) {
  const quota = response.headers()["ratelimit"]?.match(/remaining=(\d+), reset=(\d+)/);
  assert.ok(quota, "Expected the API to report its rate-limit window");
  if (Number(quota[1]) >= needed) return;
  const resetSeconds = Number(quota[2]);
  assert.ok(resetSeconds <= 60, "Unexpected API quota reset");
  const waitSeconds = Math.min(60, resetSeconds + 1);
  console.log(`Waiting ${waitSeconds}s for the API quota to reset`);
  await delay(waitSeconds * 1000);
}

async function recoveryLink(email, page) {
  const mailbox = "http://127.0.0.1:8025/api/v1";
  for (let attempt = 0; attempt < 8; attempt++) {
    const result = await fetch(mailbox + "/search?query=" + encodeURIComponent("to:" + email), {
      signal: AbortSignal.timeout(5000),
    });
    const { messages } = await result.json();
    for (const item of messages) {
      const response = await fetch(mailbox + "/message/" + item.ID, { signal: AbortSignal.timeout(5000) });
      const message = await response.json();
      const token = String(message.HTML).match(new RegExp("/" + page + "#token=([a-f0-9]{64})"));
      if (token) return origin + "/" + page + "#token=" + token[1];
    }
    await delay(300);
  }
  throw new Error("Recovery message did not arrive in Mailpit");
}

function start(entry, args, cwd, env) {
  const child = spawn(process.execPath, [entry, ...args], {
    cwd,
    env: { ...process.env, ...env },
    stdio: "inherit",
    windowsHide: true,
  });
  children.push(child);
  return child;
}
async function ready(url, child) {
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) throw new Error("Test service exited while waiting for readiness.");
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(1500) })).ok) return;
    } catch {}
    await delay(400);
  }
  throw new Error("Timed out waiting for " + url);
}
async function assertFree(url) {
  let occupied = false;
  try {
    await fetch(url, { signal: AbortSignal.timeout(1500) });
    occupied = true;
  } catch {}
  assert.equal(occupied, false, "Test service port is already in use");
}
async function auditLayout(page, name, anchor = page.getByRole("heading", { level: 1 }).first()) {
  if (process.env.AGRISPHERE_BROWSER_AUDIT !== "1") return;
  if (process.env.AGRISPHERE_VISUAL_TARGET && !process.env.AGRISPHERE_VISUAL_TARGET.split(",").includes(name))
    return;
  if (process.env.AGRISPHERE_BROWSER_FOCUS === "design-monitoring" && name !== "monitoring") return;
  const original = page.viewportSize();
  const widths = [
    [320, 720],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1280, 800],
    [1440, 900],
    [1920, 1080],
  ];
  for (const [width, height] of widths) {
    await page.setViewportSize({ width, height });
    await anchor.waitFor();
    if (name.startsWith("landing")) await page.evaluate(() => window.scrollTo(0, 0));
    else
      await anchor.evaluate((node) =>
        window.scrollTo({ top: node.getBoundingClientRect().top + window.scrollY - 80, behavior: "instant" }),
      );
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow <= 1, `${name} @ ${width} overflowed by ${overflow}px`);
    if (name === "satellite-comparison")
      await page.waitForFunction(() => {
        const images = [...document.querySelectorAll("img.leaflet-image-layer")];
        return (
          images.length === 2 &&
          images.every((image) => {
            const map = image.closest(".leaflet-container").getBoundingClientRect();
            const overlay = image.getBoundingClientRect();
            return (
              image.naturalWidth > 0 &&
              overlay.left >= map.left - 2 &&
              overlay.right <= map.right + 2 &&
              overlay.top >= map.top - 2 &&
              overlay.bottom <= map.bottom + 2
            );
          })
        );
      });
    await page.screenshot({ path: path.join(root, "frontend", ".next-e2e", `audit-${name}-${width}.png`) });
    if (
      width === 1280 &&
      [
        "landing",
        "login",
        "register-ta",
        "dashboard",
        "farm-registration",
        "monitoring",
        "marketplace",
        "auctions",
        "finance",
        "action-rooms",
        "settings",
        "forgot-password",
        "reset-password",
        "verify-email",
      ].includes(name)
    ) {
      await page.screenshot({
        fullPage: true,
        path: path.join(root, "frontend", ".next-e2e", `closure-full-${name}.png`),
      });
    }
  }
  if (process.env.AGRISPHERE_RELEASE_AUDIT === "1") {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const originalDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
    const toggle = page.getByRole("button", { name: /Toggle color theme|வண்ணத் தோற்றத்தை மாற்றவும்/ }).first();
    for (const dark of [false, true]) {
      if ((await page.evaluate(() => document.documentElement.classList.contains("dark"))) !== dark) {
        await toggle.click();
        await page.waitForFunction(
          (value) => document.documentElement.classList.contains("dark") === value,
          dark,
        );
      }
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await anchor.waitFor();
        await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        await anchor.evaluate((node) =>
          window.scrollTo({
            top: node.getBoundingClientRect().top + window.scrollY - 80,
            left: 0,
            behavior: "instant",
          }),
        );
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (width === 390 && ["login", "reset-password"].includes(name))
          console.log(
            "Account text geometry",
            name,
            await anchor.evaluate((node) => {
              const range = document.createRange();
              range.selectNodeContents(node);
              const box = range.getBoundingClientRect(),
                style = getComputedStyle(node);
              return {
                left: box.left,
                right: box.right,
                font: style.font,
                whiteSpace: style.whiteSpace,
                textAlign: style.textAlign,
                elementLeft: node.getBoundingClientRect().left,
              };
            }),
          );
        if (overflow > 1) {
          await page.screenshot({
            path: path.join(root, "frontend", ".next-e2e", `closure-${name}-overflow-${width}.png`),
          });
          console.log(
            "Overflow diagnosis",
            name,
            width,
            overflow,
            await page.evaluate(() =>
              [...document.querySelectorAll("body *")]
                .map((node) => ({
                  tag: node.tagName,
                  classes: String(node.className).slice(0, 100),
                  left: Math.round(node.getBoundingClientRect().left),
                  right: Math.round(node.getBoundingClientRect().right),
                }))
                .filter((node) => node.right > innerWidth + 1 || node.left < -1)
                .slice(0, 12),
            ),
          );
        }
        assert.ok(overflow <= 1, `${name} theme overflow at ${width}`);
        await page.screenshot({
          path: path.join(
            root,
            "frontend",
            ".next-e2e",
            `release-${name}-${dark ? "dark" : "light"}-${width}.png`,
          ),
        });
      }
    }
    if (originalDark) {
      await toggle.click();
      await page.waitForFunction(() => document.documentElement.classList.contains("dark"));
    } else {
      await toggle.click();
      await page.waitForFunction(() => !document.documentElement.classList.contains("dark"));
    }
  }
  if (process.env.AGRISPHERE_DESIGN_REVIEW === "1") {
    const startingLanguage = await page.locator("html").getAttribute("lang");
    const startingDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
    const languageControl = page.getByRole("combobox", { name: /Display language|காட்சி மொழி/ });
    const themeControl = page
      .getByRole("button", { name: /Toggle color theme|வண்ணத் தோற்றத்தை மாற்றவும்/ })
      .first();
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const language of ["en", "ta"]) {
      await languageControl.selectOption(language);
      await page.waitForFunction((lang) => document.documentElement.lang === lang, language);
      for (const dark of [false, true]) {
        if ((await page.evaluate(() => document.documentElement.classList.contains("dark"))) !== dark)
          await themeControl.click();
        await page.waitForFunction(
          (value) => document.documentElement.classList.contains("dark") === value,
          dark,
        );
        for (const width of process.env.AGRISPHERE_PREMIUM_REVIEW === "1"
          ? [320, 390, 768, 1024, 1280, 1440, 1920]
          : [390, 1280]) {
          await page.setViewportSize({ width, height: 900 });
          await page.evaluate(async () => {
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
            await document.fonts.ready;
            window.scrollTo({ top: 0, behavior: "instant" });
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          });
          await page.waitForTimeout(80);
          await page.evaluate(() => {
            for (const node of [document.documentElement, document.body, document.querySelector("main")])
              node?.scrollTo({ top: 0, left: 0, behavior: "instant" });
            window.scrollTo({ top: 0, left: 0, behavior: "instant" });
          });
          await page.waitForFunction(() => scrollY === 0 && scrollX === 0);
          const accountHeader = page.locator(".vision-account>header");
          if (await accountHeader.count()) {
            await accountHeader.evaluate((node) =>
              node.scrollIntoView({ block: "start", behavior: "instant" }),
            );
            await page.waitForFunction(
              () => document.querySelector(".vision-account>header").getBoundingClientRect().top >= 0,
            );
          }
          assert.ok(
            (await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1,
            `${name} ${language} ${dark ? "dark" : "light"} overflow at ${width}`,
          );
          const rendered = await page.locator("body").innerText();
          assert.ok(!/[\uFFFD]|\?{3,}/u.test(rendered), `${name}: corrupted rendered text`);
          if (language === "ta")
            assert.match(rendered, /[\u0B80-\u0BFF]/u, `${name}: rendered Tamil missing`);
          if ([390, 1280].includes(width))
            await page.screenshot({
              path: path.join(
                root,
                "frontend",
                ".next-e2e",
                `design-${name}-${language}-${dark ? "dark" : "light"}-${width}.png`,
              ),
            });
          if (width === 1280 && (process.env.AGRISPHERE_PREMIUM_REVIEW === "1" || name === "auction-lot"))
            await page.screenshot({
              fullPage: true,
              path: path.join(
                root,
                "frontend",
                ".next-e2e",
                `premium-full-${name}-${language}-${dark ? "dark" : "light"}.png`,
              ),
            });
        }
      }
    }
    await languageControl.selectOption(startingLanguage || "en");
    if ((await page.evaluate(() => document.documentElement.classList.contains("dark"))) !== startingDark)
      await themeControl.click();
    await page.waitForFunction(
      (value) => document.documentElement.classList.contains("dark") === value,
      startingDark,
    );
  }
  await page.setViewportSize(original);
}
function killTestChild(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === "win32" && child.spawnfile.endsWith("python.exe"))
    spawnSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true });
  child.kill();
}
async function stopTestChild(child) {
  const stopped = once(child, "exit", { signal: AbortSignal.timeout(6000) });
  killTestChild(child);
  await stopped;
}

async function verifyPaddyArrivals(page) {
  await page.goto(origin + "/marketplace");
  const arrivals = page.locator("#paddy-arrivals");
  const compare = arrivals.getByText("Compare arrivals by month", { exact: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await compare.focus();
  if (await compare.evaluate((node) => node.parentElement.open)) await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  const reportingMonth = arrivals.getByLabel("Reporting month");
  assert.equal(await reportingMonth.inputValue(), "2026-09");
  await arrivals.getByText("Actual sales and traded quantities are unavailable", { exact: false }).waitFor();
  await arrivals.screenshot({
    path: path.join(root, "frontend", ".next-e2e", "paddy-arrivals-en-desktop.png"),
  });
  await reportingMonth.selectOption("2024-08");
  await arrivals.getByText("273.12 tonnes", { exact: true }).waitFor();
  assert.equal(await arrivals.getByText(/No arrivals reported in this archive/).count(), 2);
  await page.getByLabel("Display language").selectOption("ta");
  await page.setViewportSize({ width: 390, height: 844 });
  await arrivals.getByRole("heading", { name: "சந்தை வரத்து மற்றும் விலை வரலாறு" }).waitFor();
  assert.equal(await arrivals.getByLabel("பதிவு மாதம்").inputValue(), "2024-08");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await arrivals.screenshot({
    path: path.join(root, "frontend", ".next-e2e", "paddy-arrivals-ta-mobile.png"),
  });
  const commodity = arrivals.getByLabel("வரலாற்று விளைபொருள்");
  assert.equal(await commodity.locator("option").count(), 12);
  await commodity.selectOption("tomato");
  const market = arrivals.getByLabel("வரலாற்றுச் சந்தை");
  assert.equal(await market.inputValue(), "");
  await market.selectOption({ index: 1 });
  const history = arrivals.getByText("இந்தச் சந்தையின் மாதாந்திர வரலாறு", { exact: true });
  await history.focus();
  await page.keyboard.press("Enter");
  await arrivals.getByRole("table").waitFor();
  assert.ok((await arrivals.getByRole("row").count()) > 12);
  for (const width of [320, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(() => ({
      screen: innerWidth,
      document: document.documentElement.scrollWidth,
      elements: [...document.querySelectorAll("main *")]
        .filter(
          (element) =>
            element.getBoundingClientRect().right > innerWidth + 1 && !element.closest('[role="region"]'),
        )
        .slice(0, 8)
        .map((element) => element.tagName + " " + element.textContent.slice(0, 40)),
    }));
    assert.equal(overflow.document <= overflow.screen, true, JSON.stringify(overflow));
  }
  console.log(
    "PASS archive of 12 crops, market filter, keyboard history, sparse month, Tamil and 320/390/1280/1920 widths",
  );
}
async function verifySmallField(page, api, startApi, apiEnv) {
  const { ring, result } = JSON.parse(await readFile(smallFieldPath, "utf8"));
  assert.ok(result.quality_flags.includes("small_farm_relative_to_resolution"));
  const created = await page.request.post(origin + "/api/farms/add", {
    headers: { Origin: origin },
    data: {
      farmName: "Small field acceptance",
      cropType: "Rice",
      district: "Madurai",
      location: { lng: ring[0][0] + 0.00008, lat: ring[0][1] + 0.00008 },
      boundaries: ring,
    },
  });
  assert.equal(created.status(), 201, await created.text());
  const farm = (await created.json()).data;
  const farmApi = origin + "/api/intelligence/" + farm._id;
  const day = result.acquired_at.slice(0, 10);
  const processed = await page.request.post(farmApi + "/satellite/process", {
    headers: { Origin: origin },
    data: {
      item_id: result.item_id,
      sensor: result.sensor,
      start_date: day,
      end_date: day,
    },
  });
  assert.equal(processed.status(), 200, await processed.text());
  const listing = await page.request.get(farmApi + "/satellite/previews");
  const { id: observation } = (await listing.json()).data[0];
  const imageURL = farmApi + "/satellite/previews/" + observation + "/QUALITY";
  const before = await page.request.get(imageURL);
  assert.equal(before.status(), 200);
  assert.deepEqual(await before.body(), Buffer.from(result.spatial.layers.QUALITY, "base64"));

  await page.goto(origin + "/monitoring");
  await page.locator("select[name=monitoringFarm]").selectOption({ label: "Small field acceptance" });
  const assessment = await clickResponse(page, "Load field outlook", "/assessment");
  assert.equal(assessment.sources.weather.forecast.time.length, 7);
  assert.equal(assessment.sources.weather.cache_hit, true);
  assert.equal(assessment.yield_model.historical_reference_available, true);
  assert.equal(assessment.yield_model.status, "unavailable");
  await page.getByText("Current conditions", { exact: true }).waitFor();
  await page.getByText("Daily weather forecast", { exact: true }).click();
  await page.getByRole("columnheader", { name: "Date (IST)" }).waitFor();
  const evidence = page.locator("summary").filter({ hasText: "Supporting evidence" }).first();
  await evidence.focus();
  await page.keyboard.press("Enter");
  assert.equal(await evidence.evaluate((node) => node.parentElement.open), true);
  assert.equal(await evidence.evaluate((node) => getComputedStyle(node).outlineStyle), "solid");
  await auditLayout(
    page,
    "field-assessment",
    page.getByRole("heading", { name: "Integrated farm assessment" }),
  );
  await page.getByLabel("Display language").selectOption("ta");
  await page.getByText("தற்போதைய நிலை", { exact: true }).waitFor();
  await auditLayout(page, "field-assessment-ta", page.getByText("தற்போதைய நிலை", { exact: true }));
  await page.getByLabel("காட்சி மொழி", { exact: true }).selectOption("en");
  console.log("PASS unified monitoring overview, seven-day fixture, cache age and Tamil heading");
  await page.goto(origin + "/dashboard");
  await page.getByRole("button", { name: "Check weather and recent imagery" }).click();
  await page.getByText("27 °C", { exact: true }).waitFor();
  await page.getByText("Latest usable satellite acquisition", { exact: true }).waitFor();
  await auditLayout(
    page,
    "dashboard-field",
    page.getByRole("heading", { name: "Small field acceptance", exact: true }).first(),
  );
  console.log("PASS dashboard field snapshot uses assessment data");

  await stopTestChild(api);
  await new Promise((resolve) => {
    science.close(resolve);
    science.closeAllConnections();
  });
  const scienceDir = path.join(root, "ai-service");
  const python = path.join(scienceDir, ".venv", "Scripts", "python.exe");
  const launchScience = async () => {
    const child = spawn(
      python,
      ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", new URL(apiEnv.INTELLIGENCE_URL).port],
      {
        cwd: scienceDir,
        stdio: "inherit",
        windowsHide: true,
        env: { ...process.env, INTELLIGENCE_API_KEY: scienceKey },
      },
    );
    children.push(child);
    await ready(apiEnv.INTELLIGENCE_URL + "/health", child);
    return child;
  };
  const firstScience = await launchScience();
  await stopTestChild(firstScience);
  await launchScience();
  await ready(backend + "/health", startApi());
  const after = await page.request.get(imageURL);
  assert.equal(after.status(), 200);
  assert.deepEqual(await after.body(), await before.body());

  await page.goto(origin + "/monitoring");
  await page.locator("select[name=monitoringFarm]").selectOption({ label: "Small field acceptance" });
  await page.getByRole("button", { name: "Satellite intelligence", exact: true }).click();
  await page.route("https://tile.openstreetmap.org/**", (route) => route.abort());
  await page.getByRole("button", { name: "Open satellite imagery", exact: true }).click();
  await page.getByLabel("Map layer", { exact: true }).selectOption("QUALITY");
  const overlay = page.locator('img.leaflet-image-layer[src*="/QUALITY?"]');
  await page.waitForFunction(
    () => document.querySelector('img.leaflet-image-layer[src*="/QUALITY?"]')?.naturalWidth > 0,
  );
  await page.getByText("This field has too few pixels to interpret variation within it reliably.").waitFor();
  const satellitePanel = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Satellite imagery and index maps", exact: true }) })
    .last();
  const tileStatus = satellitePanel
    .getByRole("status")
    .filter({ hasText: "Some basemap tiles could not load" });
  await tileStatus.waitFor();
  await satellitePanel.getByRole("button", { name: "Retry basemap" }).focus();
  await page.keyboard.press("Enter");
  await tileStatus.waitFor();
  const mask = await overlay.evaluate((img) => {
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const context = canvas.getContext("2d");
    context.drawImage(img, 0, 0);
    const alpha = Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data).filter(
      (_, i) => i % 4 === 3,
    );
    return { clear: alpha.filter((a) => a === 0).length, visible: alpha.filter((a) => a === 255).length };
  });
  assert.ok(mask.clear > 0 && mask.visible > 0);
  const placement = await overlay.evaluate((img) => {
    const raster = img.getBoundingClientRect();
    const field = img
      .closest(".leaflet-container")
      .querySelector(".leaflet-overlay-pane path")
      .getBoundingClientRect();
    const x = Math.max(0, Math.min(raster.right, field.right) - Math.max(raster.left, field.left));
    const y = Math.max(0, Math.min(raster.bottom, field.bottom) - Math.max(raster.top, field.top));
    return {
      fraction: (x * y) / (field.width * field.height),
      rendering: getComputedStyle(img).imageRendering,
    };
  });
  assert.ok(placement.fraction >= 0.9, JSON.stringify(placement));
  assert.equal(placement.rendering, "pixelated");
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page
      .getByRole("heading", { name: "Satellite imagery and index maps" })
      .evaluate((node) => node.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: path.join(root, "frontend", ".next-e2e", `small-field-${width}.png`) });
  }
  console.log(
    "PASS public Sentinel-2 small field, transparent quality pixels, and exact PNG after backend and Python science restarts",
    mask,
  );
}

async function test() {
  await assertFree(backend + "/health");
  await assertFree(origin + "/");
  await new Promise((resolve) => science.listen(0, "127.0.0.1", resolve));
  const apiEnv = {
    PORT: "5101",
    APP_ORIGINS: origin,
    APP_URL: origin,
    NODE_ENV: "development",
    MONGO_URI: mongo,
    JWT_SECRET: secret,
    EMAIL_ENABLED: "true",
    EMAIL_MODE: "mailpit",
    FARM_PLAN_EMAIL_ENABLED: "false",
    FARM_PLAN_OLLAMA_ENABLED: "false",
    INTELLIGENCE_API_KEY: scienceKey,
    INTELLIGENCE_URL: "http://127.0.0.1:" + science.address().port,
    RICE_RESEARCH_ENABLED: riceResearch ? "true" : "false",
  };
  const startApi = () => start("server.js", [], path.join(root, "backend"), apiEnv);
  const api = startApi();
  await ready(backend + "/health", api);
  const ui = start(
    "node_modules/next/dist/bin/next",
    ["dev", "--port", "3100", "--hostname", "127.0.0.1"],
    path.join(root, "frontend"),
    {
      BACKEND_INTERNAL_URL: backend,
      NEXT_PUBLIC_BACKEND_URL: "/api",
      NEXT_PUBLIC_SOCKET_URL: "http://localhost:5101",
      AGRISPHERE_NEXT_DIST: ".next-e2e",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  );
  await ready("http://127.0.0.1:3100/login", ui);
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      ...(process.env.AGRISPHERE_RECORD_FULL === "1"
        ? {
            recordVideo: {
              dir: path.join(root, "frontend", ".next-e2e", "premium-recordings"),
              size: { width: 1280, height: 900 },
            },
          }
        : {}),
    });
    // New visitors start in the farmer view; these workflows check the full professional evidence.
    await page.addInitScript(() => {
      if (!localStorage.getItem("agrivision.experience"))
        localStorage.setItem("agrivision.experience", "professional");
    });
    const chartWarnings = [];
    const renderingErrors = [];
    page.on("console", (message) => {
      if (
        message.text().includes("of chart should be greater than 0") ||
        message.text().includes("Encountered two children with the same key")
      )
        chartWarnings.push(message.text());
      if (/hydration|hydrated but|server rendered HTML didn't match/i.test(message.text()))
        renderingErrors.push(message.text().slice(0, 200));
    });
    page.on("pageerror", (error) => renderingErrors.push(error.message));
    page.setDefaultTimeout(12000);
    await page.goto(origin + "/");
    const skip = page.getByRole("link", { name: "Skip to content", exact: true });
    await skip.focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement?.id), "main-content");
    const evidenceNav = page.getByRole("navigation", { name: "Preview real evidence" });
    await evidenceNav.getByRole("link", { name: "Climate & crops" }).press("Enter");
    await page.getByRole("heading", { name: "Read the season ahead." }).waitFor();
    await evidenceNav.getByRole("link", { name: "Earth intelligence" }).press("Enter");
    await auditLayout(page, "landing");
    await page.getByRole("heading", { name: "Field observations and market prices" }).waitFor();
    const compareDates = page.getByRole("button", { name: "Compare two dates", exact: true });
    await compareDates.click();
    assert.equal(await page.getByRole("img", { name: /NDVI display/ }).count(), 1);
    await compareDates.click();
    assert.equal(await page.getByRole("img", { name: /NDVI display/ }).count(), 2);
    await page.getByRole("button", { name: "Climate & crops" }).click();
    await page.getByRole("heading", { name: "Read the season ahead." }).waitFor();
    await page.getByRole("cell", { name: "38.7", exact: true }).waitFor();
    await page.getByRole("button", { name: "Market reports" }).click();
    await page.getByRole("heading", { name: "Compare prices before you sell." }).waitFor();
    await page.getByLabel("Asking price").fill("2200");
    await page.getByLabel("Transport cost").fill("125");
    await page.getByText(/After transport.*2,075/).waitFor();
    await page.getByRole("heading", { name: "Sustainable Development Goals" }).waitFor();
    await page.getByLabel("Display language").selectOption("ta");
    await page.getByRole("heading", { name: "வயல் பதிவுகளும் சந்தை விலைகளும்" }).waitFor();
    await auditLayout(page, "landing-ta");
    await page.screenshot({ path: path.join(root, "frontend", ".next-e2e", "landing-ta-mobile.png") });
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "landing-review") {
      const language = page.getByLabel("காட்சி மொழி", { exact: true });
      for (const width of [320, 390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        assert.ok((await language.boundingBox()).width >= 86);
      }
      console.log("PASS landing evidence links and language control at 320/390/1280 px");
      return;
    }
    await page.getByRole("link", { name: "கணக்கை உருவாக்கவும்", exact: true }).click();
    await page.waitForURL("**/register");
    await page.reload();
    await page.getByRole("heading", { name: "உங்கள் கணக்கை உருவாக்கவும்" }).waitFor();
    assert.equal(await page.locator("html").getAttribute("lang"), "ta");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.setViewportSize({ width: 1280, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({ path: path.join(root, "frontend", ".next-e2e", "register-ta-desktop.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    const email = "browser-" + name + "@example.test",
      password = randomBytes(18).toString("hex");
    await page.getByLabel("முழுப் பெயர்").fill("Browser test farmer");
    await page.getByLabel("மின்னஞ்சல் முகவரி").fill(email);
    await page.getByLabel("கடவுச்சொல்", { exact: true }).fill(password);
    const passwordField = page.getByLabel("கடவுச்சொல்", { exact: true });
    await page.getByRole("button", { name: "கடவுச்சொல்லைக் காட்டவும்" }).press("Enter");
    assert.equal(await passwordField.getAttribute("type"), "text");
    await page.getByRole("button", { name: "கடவுச்சொல்லை மறைக்கவும்" }).press("Enter");
    assert.equal(await passwordField.getAttribute("type"), "password");
    const farmerOption = page.getByRole("radio", { name: /^விவசாயி/ });
    await farmerOption.focus();
    await farmerOption.press("ArrowDown");
    assert.equal(await page.getByRole("radio", { name: /^வணிகர்/ }).isChecked(), true);
    await page.getByRole("radio", { name: /^வணிகர்/ }).press("ArrowUp");
    assert.equal(await farmerOption.isChecked(), true);
    await auditLayout(page, "register-ta");
    await page.getByRole("button", { name: "கணக்கை உருவாக்கவும்" }).press("Enter");
    await page.waitForURL("**/dashboard");
    await page.getByRole("heading", { name: "பணிகள் கண்ணோட்டம்" }).waitFor();
    assert.equal(await page.locator("html").getAttribute("lang"), "ta");
    await page.screenshot({
      timeout: 30000,
      path: path.join(root, "frontend", ".next-e2e", "dashboard-ta-mobile.png"),
    });
    await page.getByLabel("காட்சி மொழி").selectOption("en");
    await page.getByRole("heading", { name: "Operations overview" }).waitFor();
    await auditLayout(page, "dashboard");
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "dashboard-closure") return;
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.screenshot({ path: path.join(root, "frontend", ".next-e2e", "dashboard-en-desktop.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    const cookie = (await page.context().cookies()).find((item) => item.name === "agrisphere_session");
    assert.equal(cookie?.httpOnly, true);
    assert.equal(cookie?.sameSite, "Strict");
    assert.equal(await page.evaluate(() => localStorage.getItem("token")), null);
    console.log("PASS mobile register and cookie dashboard");
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "account-layout") {
      for (const route of ["/login", "/register", "/forgot-password", "/reset-password", "/verify-email"]) {
        await page.goto(origin + route);
        await auditLayout(page, route.slice(1));
        const bounds = await page.getByRole("heading", { level: 1 }).first().boundingBox();
        assert.ok(
          bounds && bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width,
          "Account heading outside viewport: " + route,
        );
      }
      console.log("PASS account heading containment and rendered screenshots at320-1920widths");
      return;
    }
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "session-two") {
      await (await import("./session-two.mjs")).sessionTwoAcceptance(page, origin, root, mongo);
      return;
    }
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "farm-diary") {
      await (await import("./farm-diary.mjs")).farmDiaryAcceptance(page, origin, root);
      return;
    }
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "arrivals-review") {
      const directory = path.join(root, "frontend", ".next-e2e");
      const recording = await browser.newContext({
        storageState: await page.context().storageState(),
        viewport: { width: 1280, height: 900 },
        recordVideo: { dir: directory, size: { width: 1280, height: 900 } },
      });
      try {
        const review = await recording.newPage();
        const video = review.video();
        await verifyPaddyArrivals(review);
        await delay(900);
        await recording.close();
        await video.saveAs(path.join(directory, "paddy-arrivals-interaction.webm"));
        await video.delete();
      } finally {
        await recording.close();
      }
      return;
    }
    const openNavigation = page.getByRole("button", { name: "Open navigation" });
    await openNavigation.focus();
    await openNavigation.press("Enter");
    const closeNavigation = page.getByRole("button", { name: "Close navigation" });
    await closeNavigation.waitFor();
    await closeNavigation.press("Escape");
    await page.getByRole("button", { name: "Open navigation", expanded: false }).waitFor();
    assert.equal(await openNavigation.evaluate((button) => button === document.activeElement), true);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(origin + "/settings");
    const resend = "**/api/users/resend-verification";
    await page.route(resend, (route) =>
      route.fulfill({ status: 202, json: { success: true, message: "Verification email queued" } }),
    );
    await page.getByRole("button", { name: "Resend Verification Email" }).press("Enter");
    await page.getByRole("status").getByText("Verification email queued for delivery.").waitFor();
    await page.unroute(resend);
    await page.getByLabel("Display language").selectOption("ta");
    await page.route(resend, (route) =>
      route.fulfill({ status: 503, json: { success: false, message: "Email delivery unavailable" } }),
    );
    await page.getByRole("button", { name: "சரிபார்ப்பு மின்னஞ்சலை மீண்டும் அனுப்பவும்" }).press("Enter");
    await page
      .getByRole("alert")
      .getByText("மின்னஞ்சல் அனுப்பும் சேவை தற்போது கிடைக்கவில்லை. பின்னர் மீண்டும் முயலவும்.")
      .waitFor();
    await page.unroute(resend);
    await page.getByLabel("காட்சி மொழி").selectOption("en");
    console.log("PASS Settings distinguishes queued delivery and unavailable email in English and Tamil");
    await page.goto(await recoveryLink(email, "verify-email"));
    await auditLayout(page, "verify-email");
    await page.getByRole("button", { name: "Verify Email", exact: true }).click();
    await page.getByText("Email verified successfully").waitFor();
    console.log("PASS browser email verification through Mailpit");
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "spatial") {
      assert.ok(smallFieldPath, "Set AGRISPHERE_SMALL_FIELD_SAMPLE to a public raster probe result");
      await verifySmallField(page, api, startApi, apiEnv);
      return;
    }
    await page.goto(origin + "/settings");
    await page.getByRole("button", { name: "Account Security" }).waitFor();
    await auditLayout(page, "settings");
    await page.getByText("User Profile", { exact: true }).first().waitFor();
    await page.goto(origin + "/farms");
    await page.getByLabel("Farm name").waitFor();
    await auditLayout(page, "farm-registration");
    await page.getByRole("heading", { name: "Register a farm" }).waitFor();
    await page.getByLabel("Farm name").fill("Browser field");
    await page.getByLabel("Crop", { exact: true }).fill("Rice");
    await page.getByLabel("District (optional)", { exact: true }).fill("Madurai");
    await page
      .getByLabel("Coordinates (optional alternative to drawing)")
      .fill("78.1,9.91\n78.102,9.91\n78.102,9.912\n78.1,9.912");
    await page.getByRole("button", { name: "Register farm" }).click();
    await page.getByText("Farm registered.", { exact: false }).waitFor();
    const fieldFocus = page.getByLabel("Focus map on a field");
    await fieldFocus.selectOption({ label: "Browser field" });
    const fieldDetails = page.getByRole("region", { name: "Selected field", exact: true });
    await fieldDetails.getByRole("button", { name: "Edit field details" }).click();
    await fieldDetails.getByLabel("Soil type (user entered, optional)").fill("Clay loam");
    const savedDetails = await clickResponse(
      page,
      "Save field details",
      "/farms/" + (await fieldFocus.inputValue()),
      200,
      "PATCH",
    );
    assert.equal(savedDetails.soilType, "Clay loam");
    assert.equal(savedDetails.boundaries.coordinates[0].length, 5);
    await fieldFocus.selectOption("");
    console.log("PASS farm registration with coordinates");
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "premium-evidence") {
      const { premiumReview } = await import("./premium-review.mjs");
      await premiumReview({ page, root, mongo, farmId: savedDetails._id, auditLayout });
      assert.deepEqual(renderingErrors, []);
      return;
    }
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "design-monitoring") {
      await page.goto(origin + "/monitoring");
      await page.locator("select[name=monitoringFarm]").selectOption({ label: "Browser field" });
      const farmId = await page.locator("select[name=monitoringFarm]").inputValue();
      const context = page.locator(".vision-field-guidance");
      await context.locator("summary").press("Enter");
      await context.getByRole("link", { name: "Manage registered fields" }).waitFor();
      await context.locator("summary").press("Enter");
      await auditLayout(page, "monitoring");
      for (const item of [acquisition, secondAcquisition]) {
        const response = await page.request.post(
          origin + "/api/intelligence/" + farmId + "/satellite/process",
          {
            headers: { Origin: origin },
            data: {
              sensor: item.sensor,
              item_id: item.item_id,
              start_date: "2025-02-01",
              end_date: "2025-02-12",
              max_cloud: 30,
            },
          },
        );
        assert.equal(response.status(), 200, "Persist controlled spatial fixture");
      }
      await page.getByRole("button", { name: "Satellite intelligence", exact: true }).click();
      await page.getByRole("button", { name: "Open satellite imagery", exact: true }).click();
      await page.getByLabel("Map layer", { exact: true }).selectOption("NDMI");
      const mapChrome = page.locator(".vision-acquisition-maps section>div>.bg-card").first();
      assert.equal(
        await mapChrome.evaluate((node) => getComputedStyle(node).color),
        await page.locator("body").evaluate((node) => getComputedStyle(node).color),
        "Map status labels use readable theme foreground",
      );
      await page.waitForFunction(() =>
        [...document.querySelectorAll("img.leaflet-image-layer")].some(
          (img) => img.complete && img.naturalWidth === 2,
        ),
      );
      const timeline = page.getByRole("navigation", { name: "Saved acquisition timeline" });
      assert.equal(await timeline.getByRole("button").count(), 2);
      assert.match(await timeline.ariaSnapshot(), /button/);
      await timeline.getByRole("button").last().press("Enter");
      assert.equal(
        await page.getByLabel("Saved acquisition", { exact: true }).inputValue(),
        await page
          .getByLabel("Saved acquisition", { exact: true })
          .locator("option")
          .last()
          .getAttribute("value"),
      );
      for (const [width, name] of [
        [390, "mobile"],
        [1280, "desktop"],
      ]) {
        await page.setViewportSize({ width, height: 900 });
        await page
          .locator(".vision-satellite-studio")
          .screenshot({
            path: path.join(root, "frontend", ".next-e2e", `design-satellite-studio-en-${name}.png`),
          });
      }
      assert.deepEqual(renderingErrors, []);
      console.log(
        "PASS final compact monitoring layout, keyboard field guidance and acquisition timeline, accessible browser semantics, persisted authorized NDMI fixture",
      );
      return;
    }
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "workspace-review") {
      await page.goto(origin + "/dashboard");
      await clickResponse(page, "Check weather and recent imagery", "/assessment");
      await page.getByRole("link", { name: "Open field assessment" }).waitFor();
      await auditLayout(
        page,
        "dashboard-evidence",
        page.getByRole("heading", { name: "Browser field", exact: true }),
      );

      await page.goto(origin + "/loans");
      await page.getByLabel("Expected sale quantity (kg)").fill("10");
      await page.getByLabel("Illustrative price (INR/kg)").fill("5");
      await page.getByLabel("Production expenses (INR)").fill("200");
      await page.getByLabel("Transport and selling expenses (INR)").fill("0");
      await page.getByRole("button", { name: "Calculate seasonal budget" }).click();
      const margin = page.locator("figure").filter({ hasText: "Compare illustrative gross margins" });
      await margin.waitFor();
      assert.equal(await margin.locator('[data-negative="true"]').count(), 3);
      assert.match(await margin.innerText(), /150/);
      await auditLayout(page, "finance-results", margin);
      await page.getByLabel("Display language").selectOption("ta");
      await auditLayout(
        page,
        "finance-results-ta",
        page.locator("figure").filter({ hasText: "எடுத்துக்காட்டு மொத்த வரவு மீதியை ஒப்பிடவும்" }),
      );
      const tamilScenarios = page.getByRole("region", { name: "கற்பனைப் பருவச் சூழல்கள் அட்டவணை" });
      await tamilScenarios.focus();
      assert.equal(await tamilScenarios.evaluate((node) => node === document.activeElement), true);
      await page.getByLabel("காட்சி மொழி", { exact: true }).selectOption("en");

      await page.goto(origin + "/auctions");
      await auditLayout(page, "auctions");
      await page.locator("select[name=farmId]").selectOption({ label: "Browser field" });
      await page.getByLabel("Crop", { exact: true }).fill("Workspace rice lot");
      await page.getByLabel("Quantity (kg)", { exact: true }).fill("20");
      await page.getByLabel("Starting lot bid (INR)").fill("100");
      const localTime = (value) =>
        new Date(value - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      await page.getByLabel("Local start time").fill(localTime(Date.now() - 120000));
      await page.getByLabel("Local end time").fill(localTime(Date.now() + 3600000));
      await page.getByRole("button", { name: "Schedule simulation" }).click();
      const activeLot = page.getByRole("heading", { name: /Workspace rice lot/ });
      await activeLot.waitFor();
      const status = page.getByLabel("Auction status");
      await status.selectOption("upcoming");
      await activeLot.waitFor({ state: "detached" });
      await status.selectOption("");
      await activeLot.waitFor();
      await auditLayout(page, "auction-lot", activeLot);
      console.log("PASS dashboard evidence, bilingual loss chart and auction status filtering");
      return;
    }
    await page.setViewportSize({ width: 1280, height: 920 });
    await page.reload();
    await page.getByRole("heading", { name: "Browser field", exact: true }).waitFor();

    await page.getByRole("link", { name: "Add a field", exact: true }).click();
    const drawing = page.locator(".leaflet-draw-draw-polygon");
    await drawing.waitFor({ state: "visible" });

    const map = page.locator(".leaflet-container");
    if (process.env.AGRISPHERE_RELEASE_AUDIT === "1") {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
    }
    await map.scrollIntoViewIfNeeded();
    await drawing.click();

    const finish = page.getByRole("link", { name: "Finish", exact: true });
    await finish.waitFor({ state: "visible" });
    await map.locator(".leaflet-mouse-marker").waitFor({ state: "attached" });

    const box = await map.boundingBox();
    assert.ok(box);

    for (const [dx, dy] of [
      [-100, -80],
      [100, -80],
      [100, 80],
      [-100, 80],
    ]) {
      const x = box.width / 2 + dx;
      const y = box.height / 2 + dy;

      await map.click({ position: { x, y } });
      await delay(300);
      if (dx === 100 && dy === -80) {
        await page.waitForFunction(() => document.querySelectorAll(".leaflet-editing-icon").length === 2);
        await page.getByRole("button", { name: "Reference basemap", exact: true }).click();
        assert.equal(
          await map.locator(".leaflet-editing-icon").count(),
          2,
          "Basemap state changes must preserve an in-progress polygon",
        );
      }
    }

    console.log("Leaflet markers before Finish:", await map.locator(".leaflet-editing-icon").count());

    await finish.click();

    try {
      await page.getByText(/^(?:[3-9]|[1-9]\d+) map vertices selected$/).waitFor();
    } catch (error) {
      console.log("Vertex status:", await page.getByText(/map vertices selected/).textContent());
      await page.screenshot({ path: path.join(root, "frontend", ".next-e2e", "closure-map-failure.png") });
      throw error;
    }
    await page.getByLabel("Farm name").fill("Browser drawn field");
    await page.getByLabel("Crop", { exact: true }).fill("Rice");
    await page.getByRole("button", { name: "Register farm" }).click();
    await page.getByRole("heading", { name: "Browser drawn field", exact: true }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    console.log("PASS Leaflet polygon drawing and registration");
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "map-closure") return;

    await page.goto(origin + "/monitoring");
    await page.locator("select[name=monitoringFarm]").selectOption({ label: "Browser field" });
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "yield-source-review") {
      await page.getByRole("button", { name: "Crop planning", exact: true }).press("Enter");
      const heading = page.getByRole("heading", { name: "Historical district yield estimate" });
      const report = page.getByRole("link", { name: "Open the official Season and Crop Reports" });
      assert.equal(await report.getAttribute("href"), "https://des.tn.gov.in/en/node/18");
      await page.setViewportSize({ width: 1280, height: 900 });
      await heading
        .locator("..")
        .screenshot({ path: path.join(root, "frontend", ".next-e2e", "yield-reports-en.png") });
      await page.getByLabel("Display language").selectOption("ta");
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole("link", { name: "அதிகாரப்பூர்வ பருவம் மற்றும் பயிர் அறிக்கைகளைத் திறக்கவும்" }).waitFor();
      const estimate = page.getByRole("button", { name: "வரலாற்று மகசூலை மதிப்பிடவும்" });
      await page.locator("select[name=combination]").selectOption("0");
      await estimate.press("Enter");
      await page.getByText("3,200 kg/ha", { exact: true }).waitFor();
      await page
        .getByRole("heading", { name: "மாவட்டத்தின் வரலாற்று மகசூல் மதிப்பீடு" })
        .locator("..")
        .screenshot({ path: path.join(root, "frontend", ".next-e2e", "yield-reports-ta.png") });
      console.log(
        "PASS official report link, Tamil historical estimate with fixture, and 390/1280 yield captures",
      );
      return;
    }
    if (riceResearch) {
      const farmId = await page.locator("select[name=monitoringFarm]").inputValue();
      const researchPath = origin + "/api/intelligence/" + farmId + "/rice-research";
      const headers = { Origin: origin, "Content-Type": "application/json" };
      assert.equal((await fetch(researchPath, { method: "POST", headers, body: '{"index":0}' })).status, 401);
      const other = await fetch(origin + "/api/users/register", {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: "Other Rice Fixture",
          email: randomBytes(12).toString("hex") + "@example.test",
          password: randomBytes(20).toString("hex"),
          role: "farmer",
        }),
      });
      assert.equal(other.status, 201);
      assert.equal(
        (
          await fetch(researchPath, {
            method: "POST",
            headers: { ...headers, Cookie: other.headers.get("set-cookie").split(";")[0] },
            body: '{"index":0}',
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await page.request.post(researchPath, { headers, data: { index: 0, image: "unexpected" } })
        ).status(),
        400,
      );
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.getByText("Crop photo preparation", { exact: true }).press("Enter");
      await page.getByText("Rice photo research demonstration", { exact: true }).press("Enter");
      await page.getByRole("button", { name: "Load research sample" }).press("Enter");
      await page.getByRole("img", { name: "Held-out UCI rice leaf research image" }).waitFor();
      await page.getByRole("table", { name: "Holdout confusion matrix, including abstentions" }).waitFor();
      await page.getByText(/Disease screening is unavailable/).waitFor();
      await page.getByLabel("Display language").selectOption("ta");
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole("button", { name: "அடுத்த மாதிரி" }).click();
      await page.getByText(/2\/12.*தரவுத்தொகுப்பு வகை/).waitFor();
      console.log("PASS real held-out rice benchmark sample and accessible English/Tamil confusion table");
      const field = await page.request.post(origin + "/api/farms/add", {
        headers,
        data: {
          farmName: "Sesame calendar fixture",
          cropType: "Sesame",
          district: "Dindigul",
          location: { lng: 77.9805, lat: 10.3705 },
          boundaries: [
            [77.98, 10.37],
            [77.981, 10.37],
            [77.981, 10.371],
            [77.98, 10.371],
          ],
        },
      });
      assert.equal(field.status(), 201);
      await page.reload();
      await page.locator("select[name=monitoringFarm]").selectOption({ label: "Sesame calendar fixture" });
      await page.getByRole("button", { name: "பயிர்த் திட்டமிடல்", exact: true }).click();
      await page.getByText(/80–85 நாட்கள்/).waitFor();
      const sowing = page.getByLabel("உங்கள் விதைப்பு நாள்");
      await sowing.fill("2026-03-15");
      await page.getByText(/முதிர்வு மதிப்பீடு கிடைக்கவில்லை/).waitFor();
      await sowing.fill("2026-06-15");
      await page.getByText(/கால அட்டவணை முதிர்வு மதிப்பீடு/).waitFor();
      console.log("PASS district-scoped sesame sowing window, duration and Tamil feedback");
      return;
    }
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "farm-twin") {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.getByText("Farm evidence and action plan", { exact: true }).press("Enter");
      await page.getByLabel("What did you observe?").fill("Classroom fixture field note");
      await page.getByRole("button", { name: "Save observation" }).press("Enter");
      await page.getByText("Classroom fixture field note", { exact: true }).waitFor();
      const requested = page.waitForResponse(
        (response) => response.url().endsWith("/twin/runs") && response.request().method() === "POST",
      );
      await page.getByRole("button", { name: "Request assessment" }).click();
      const submitted = await requested;
      assert.equal(submitted.status(), 200);
      assert.equal((await submitted.json()).data.run?.status, "queued");
      try {
        await page.getByText("Assessment saved", { exact: true }).waitFor({ timeout: 30000 });
      } catch (error) {
        console.log(
          "Farm twin visible status:",
          await page.getByRole("status").allTextContents(),
          await page.getByRole("alert").allTextContents(),
        );
        throw error;
      }
      await page.getByRole("button", { name: "Summarize the next field check" }).click();
      await page
        .getByRole("status")
        .getByText(/Selected by plan rules/)
        .waitFor();
      const action = page.locator("article").filter({ hasText: "Field note awaiting review" });
      await action.getByRole("button", { name: "Accept check" }).press("Enter");
      await action.getByRole("button", { name: "Mark complete" }).press("Enter");
      await action.getByText(/Completed/).waitFor();
      await page.getByRole("checkbox", { name: "In-app plan change alerts" }).click();
      const emailAlerts = page.getByRole("checkbox", {
        name: "Also email plan changes when mail is enabled",
      });
      await emailAlerts.click();
      await page
        .getByRole("checkbox", { name: "Also email plan changes when mail is enabled", checked: true })
        .waitFor();
      await emailAlerts.click();
      await page
        .getByRole("checkbox", { name: "Also email plan changes when mail is enabled", checked: false })
        .waitFor();
      const monitoring = page.getByRole("checkbox", { name: /Reassess daily/ });
      await monitoring.click();
      await page.getByText(/Next scheduled review/).waitFor();
      await monitoring.click();
      await page.getByText(/Next scheduled review/).waitFor({ state: "hidden" });
      await page.getByRole("button", { name: "Load field outlook" }).click();
      await page.getByText("Compare proceeds after transport", { exact: true }).press("Enter");
      await page.getByLabel("Available sale quantity (kg)").fill("100");
      await page.getByLabel("Second market · Trip cost (INR)").fill("300");
      await page.getByLabel("Fixture market · Trip cost (INR)").fill("50");
      await page.getByText(/Illustrative proceeds after transport.*2,200/).waitFor();
      await page.getByText(/Illustrative proceeds after transport.*2,350/).waitFor();
      await page.getByText("Plan this farm’s profitability", { exact: true }).press("Enter");
      await page.getByLabel("Dated market price reference").selectOption({ index: 1 });
      await page.getByText("Area, additional costs and assumptions", { exact: true }).press("Enter");
      const budgetArea = page.locator("input[name=area]");
      assert.ok(Number(await budgetArea.inputValue()) > 0);
      for (const [name, value] of Object.entries({
        quantity: "100",
        production: "500",
        selling: "100",
        costChange: "20",
      }))
        await page.locator("input[name=" + name + "]").fill(value);
      await page.getByRole("button", { name: "Calculate seasonal budget" }).press("Enter");
      await page.getByText(/Reported price used as an assumption.*fixture/i).waitFor();
      await page.getByRole("row", { name: /Expenses 20% higher/ }).waitFor();
      await page.getByRole("button", { name: "Save for action-plan review" }).click();
      await page.getByText(/Saved as a private planning note/).waitFor();
      await page.getByLabel("Display language").selectOption("ta");
      await page.getByText("வயல் ஆதாரங்களும் செயல் திட்டமும்", { exact: true }).waitFor();
      await page.getByText("மதிப்பீடு சேமிக்கப்பட்டது", { exact: true }).waitFor();
      await page.getByText("பயிர் படம் தயாரித்தல்", { exact: true }).press("Enter");
      const photo = page.getByLabel("பயிர் அல்லது இலைப் படத்தைத் தேர்ந்தெடுக்கவும்");
      await photo.setInputFiles({
        name: "invalid.png",
        mimeType: "image/png",
        buffer: Buffer.from("fixture"),
      });
      await page.getByRole("alert").getByText("JPEG, PNG அல்லது WebP படத்தைத் தேர்ந்தெடுங்கள்.").waitFor();
      await photo.setInputFiles(path.join(root, "frontend", "public", "cinema", "planting-together.webp"));
      await page.getByText(/படக் கோப்பைப் படிக்க முடிகிறது/).waitFor();
      await page.getByText(/நோய் ஆய்வு கிடைக்கவில்லை/).waitFor();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload();
      await page.locator("select[name=monitoringFarm]").selectOption({ label: "Browser field" });
      await page.getByText("வயல் ஆதாரங்களும் செயல் திட்டமும்", { exact: true }).press("Enter");
      await page.getByText("Classroom fixture field note", { exact: true }).waitFor();
      await page.getByText(/Educational scenario.*Entered costs INR 600/).waitFor();
      await page.getByText("மதிப்பீடு சேமிக்கப்பட்டது", { exact: true }).waitFor();
      await page.goto(origin + "/loans");
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.getByLabel("காட்சி மொழி", { exact: true }).selectOption("en");
      await page.getByText("Area, additional costs and assumptions", { exact: true }).press("Enter");
      for (const [name, value] of Object.entries({
        quantity: "100",
        price: "20",
        production: "500",
        selling: "100",
        area: "2",
        labor: "100",
        irrigation: "100",
        quantityChange: "10",
        priceChange: "20",
      }))
        await page.locator("input[name=" + name + "]").fill(value);
      await page.getByRole("button", { name: "Calculate seasonal budget" }).press("Enter");
      await page.getByRole("row", { name: /Conservative.*1,440.*640/ }).waitFor();
      await page.getByRole("row", { name: /Reference.*2,000.*1,200/ }).waitFor();
      await page.getByRole("row", { name: /Favorable.*2,640.*1,840/ }).waitFor();
      await page.getByText(/Approximate break-even yield.*20 kg\/ha/).waitFor();
      console.log("PASS hypothetical margin scenarios and break-even yield");
      console.log(
        "PASS owner farm evidence, persisted note, review, daily monitoring control and Tamil mobile",
      );
      return;
    }
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "navigation-accessibility") {
      const trigger = page.getByRole("button", { name: /^Navigate/ });
      await trigger.focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog", { name: "Workspace navigation" });
      const search = dialog.getByRole("textbox", { name: "Search pages" });
      await search.waitFor();
      assert.equal(await search.evaluate((node) => document.activeElement === node), true);
      await search.fill("no-matching-workspace");
      await dialog.getByRole("status").getByText("No matching workspace").waitFor();
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.equal(await trigger.evaluate((node) => document.activeElement === node), true);
      await page.getByLabel("Display language").selectOption("ta");
      assert.equal(await page.locator("html").getAttribute("lang"), "ta");
      await page.keyboard.press("Control+k");
      await page
        .getByRole("dialog", { name: "பணியிட வழிசெலுத்தல்" })
        .getByRole("textbox", { name: "பக்கங்களைத் தேடுங்கள்" })
        .waitFor();
      await page.keyboard.press("Escape");
      console.log("PASS keyboard modal focus, announcements, dismissal and Tamil accessible names");
      return;
    }
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "crop-history") {
      await clickResponse(page, "Load field outlook", "/assessment");
      const lab = page.getByRole("link", { name: "Find your Tamil Nadu lab soil report" });
      assert.equal(await lab.getAttribute("href"), "https://www.tnagrisnet.tn.gov.in/mannvalam/soils/en");
      await page.getByRole("button", { name: "Crop planning", exact: true }).click();
      const dayAgo = (days) => new Date(Date.now() + 19800000 - days * 86400000).toISOString().slice(0, 10);
      await page.getByLabel("Planting or establishment date").fill(dayAgo(25));
      for (const label of ["Initial establishment", "Vegetative development", "Mid-season", "Late-season"])
        await page.getByLabel(new RegExp(label + " \\(days\\)")).fill("20");
      await page.getByRole("checkbox", { name: "Use a flooded-rice evapotranspiration reference" }).check();
      await clickResponse(page, "Save crop profile", "/crop-water");
      const toggle = page.getByText("Review historical crop water", { exact: true });
      await toggle.focus();
      await page.keyboard.press("Enter");
      await page.getByLabel("History start date").fill(dayAgo(16));
      await page.getByLabel("History end date").fill(dayAgo(10));
      const data = await clickResponse(page, "Calculate historical crop water", "/crop-water");
      assert.equal(data.period_kind, "archive");
      assert.equal(data.covered_days, 7);
      assert.equal(data.rainfall_mm, 14);
      assert.equal(data.crop_et_mm, 29.4);
      assert.equal(data.weather_cache_hit, true);
      await page.getByRole("heading", { name: "Historical modeled crop water" }).waitFor();
      await page.getByLabel("Display language").selectOption("ta");
      await page.getByRole("heading", { name: "கடந்த காலப் பயிர் நீர் மதிப்பீடு" }).waitFor();
      console.log("PASS historical crop-water keyboard workflow, matched dates, provenance and Tamil result");
      return;
    }
    await auditLayout(page, "monitoring");
    await page.getByRole("button", { name: "Satellite intelligence", exact: true }).click();
    await page.getByLabel("Collection sensor").waitFor();
    assert.equal(
      await page.getByRole("button", { name: "Enable collection for this farm" }).isEnabled(),
      true,
    );
    await page.getByRole("button", { name: "Observation history" }).click();
    await page.getByText("No processed observations stored", { exact: true }).waitFor();
    await page.getByLabel("Start date").fill("2025-02-01");
    await page.getByLabel("End date").fill("2025-02-28");
    await clickResponse(page, "Search acquisitions", "/satellite/search");
    await clickResponse(page, "Process next unsaved acquisition", "/satellite/process");
    const historyPanel = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Observation history", exact: true }) });
    await historyPanel.getByRole("cell", { name: "2025-02-10T09:00:00Z", exact: true }).waitFor();
    await page.reload();
    await page.locator("select[name=monitoringFarm]").selectOption({ label: "Browser field" });
    await page.getByRole("button", { name: "Satellite intelligence", exact: true }).click();
    await page.getByLabel("Start date").fill("2025-02-01");
    await page.getByLabel("End date").fill("2025-02-28");
    const resumed = await clickResponse(page, "Search acquisitions", "/satellite/search");
    assert.deepEqual(
      resumed.observations.map((item) => item.stored),
      [true, false],
    );
    await clickResponse(page, "Process next unsaved acquisition", "/satellite/process");
    assert.deepEqual(rasterRequests, [acquisition.item_id, secondAcquisition.item_id]);
    await page.getByRole("button", { name: "Observation history" }).click();
    for (const timestamp of [acquisition.acquired_at, secondAcquisition.acquired_at]) {
      await historyPanel
        .getByRole("row")
        .filter({ hasText: timestamp })
        .getByRole("cell", { name: "80.0%", exact: true })
        .waitFor();
    }
    await page.getByRole("button", { name: "Weather & soil", exact: true }).click();
    await page.getByText("Source: Fixture weather", { exact: true }).waitFor();
    await page.getByText(/modeled texture: loam/).waitFor();
    await page.getByLabel("Display language").selectOption("ta");
    assert.equal(await page.locator("main").evaluate((node) => /\?{3,}/.test(node.innerText)), false);
    const chartSection = page.getByRole("heading", { name: "வெப்பநிலை மாற்றங்கள்", exact: true }).locator("..");
    await chartSection.getByText("வரைபடத் தரவைப் பார்க்கவும்", { exact: true }).press("Enter");
    const chartTable = chartSection.getByRole("region", { name: "வெப்பநிலை மாற்றங்கள்" });
    await chartTable.focus();
    assert.equal(await chartTable.evaluate((region) => document.activeElement === region), true);
    await page.getByLabel("காட்சி மொழி", { exact: true }).selectOption("en");
    await page.getByRole("button", { name: "Satellite intelligence", exact: true }).click();
    await page.getByLabel("Earlier comparison year").fill("2020");
    const climate = await clickResponse(page, "Compare rainfall and reference ET", "/climate-comparison");
    assert.equal(climate.model, "ERA5");
    await page.getByText("ERA5 · 0.25° · UTC", { exact: true }).waitFor();
    await page
      .getByText("Mean daily minimum / maximum temperature 20.00 / 28.00 °C", { exact: true })
      .waitFor();
    await page.getByText("Provider retrieval: 2025-03-01T00:00:00Z · cached", { exact: true }).waitFor();
    await page.getByLabel("Display language").selectOption("ta");
    await page.getByText("சராசரி தினசரி குறைந்த / அதிக வெப்பநிலை 20.00 / 28.00 °C", { exact: true }).waitFor();
    await page.getByLabel("காட்சி மொழி", { exact: true }).selectOption("en");
    console.log("PASS matched-climate model, provenance and temperature labels in English and Tamil");
    await page.getByRole("button", { name: "Overview", exact: true }).click();
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "evidence") {
      await page.route("**/intelligence/*/assessment", async (route) => {
        const response = await route.fetch();
        const json = await response.json();
        json.data.crop_water = {
          status: "available",
          rainfall_minus_crop_et_mm: -10,
          covered_days: 7,
          requested_days: 7,
        };
        await route.fulfill({ response, json });
      });
    }
    const fieldOutlook = await clickResponse(page, "Load field outlook", "/assessment");
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "evidence") {
      assert.equal(fieldOutlook.sources.weather.status, "available", fieldOutlook.sources.weather.reason);
      assert.equal(fieldOutlook.crop_water.rainfall_minus_crop_et_mm, -10);
    }
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "rice-coverage") {
      await page.getByText(/District price records checked: 42.*Markets: 2/).waitFor();
      await page.getByLabel("Display language").selectOption("ta");
      await page.getByText(/சரிபார்க்கப்பட்ட மாவட்ட விலைப் பதிவுகள்.*42/).waitFor();
      await page.getByLabel("காட்சி மொழி", { exact: true }).selectOption("en");
      await page.getByRole("button", { name: "Crop planning", exact: true }).click();
      const flooded = page.getByRole("checkbox", { name: "Use a flooded-rice evapotranspiration reference" });
      assert.equal(await flooded.isChecked(), false);
      await page
        .getByLabel("Planting or establishment date")
        .fill(new Date(Date.now() + 19800000).toISOString().slice(0, 10));
      for (const label of ["Initial establishment", "Vegetative development", "Mid-season", "Late-season"])
        await page.getByLabel(new RegExp(label + " \\(days\\)")).fill("20");
      await flooded.focus();
      await page.keyboard.press("Space");
      const [waterResponse] = await Promise.all([
        page.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/crop-water")),
        page.getByRole("button", { name: "Save crop profile", exact: true }).click(),
      ]);
      assert.equal(waterResponse.status(), 200);
      const water = (await waterResponse.json()).data;
      assert.equal(water.status, "available");
      assert.match(water.source, /flooded-rice reference/);
      assert.equal(water.daily[0].coefficient, 1.05);
      await waitForGlobalQuota(waterResponse, 2);
      await flooded.uncheck();
      const withheld = await clickResponse(page, "Save crop profile", "/crop-water");
      assert.equal(withheld.status, "unavailable");
      console.log(
        "PASS bilingual district coverage and keyboard-enabled flooded-rice profile with withdrawal",
      );
      return;
    }
    const rainButton = page.getByRole("button", { name: "Compare rainfall with 1991–2020", exact: true });
    await rainButton.focus();
    const [rainfallResponse] = await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/rainfall-context")),
      page.keyboard.press("Enter"),
    ]);
    assert.equal(rainfallResponse.status(), 200);
    const rainfallPanel = page
      .getByRole("heading", { name: /^(Historical rainfall context|மழைப்பொழிவு வரலாற்று ஒப்பீடு)$/ })
      .locator("..");
    await rainfallPanel.getByText(/Percentile 15.0/).waitFor();
    await rainfallPanel.getByText(/Complete reference periods 29\/30/).waitFor();
    await rainfallPanel.getByText("Rainfall source details", { exact: true }).click();
    await rainfallPanel.getByText(/Reference period.*2025-03-01T00:00:00Z.*cached/).waitFor();
    await page.getByLabel("Display language").selectOption("ta");
    await rainfallPanel.getByText(/சதவீதத் தரவரிசை 15.0/).waitFor();
    await page.getByLabel("காட்சி மொழி", { exact: true }).selectOption("en");
    console.log("PASS keyboard rainfall request, 30-year coverage, original retrieval and Tamil units");
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "rainfall") return;
    if (process.env.AGRISPHERE_BROWSER_FOCUS === "evidence") {
      await page
        .getByText(/The historical comparison and crop outlook both point to checking field moisture/)
        .waitFor();
      const stationNote = rainfallPanel.getByText("What Chennai and Coimbatore station comparisons found", {
        exact: true,
      });
      await stationNote.focus();
      await page.keyboard.press("Enter");
      await rainfallPanel.getByText(/35 mm more rain than the Coimbatore gauge and 22 mm less/).waitFor();
      await page.getByLabel("Display language").selectOption("ta");
      await rainfallPanel.getByText(/மழை வேறுபாடுகள் இந்த இரண்டு நிலையங்களிலும் எதிர்த் திசைகளில்/).waitFor();
      await rainfallPanel.screenshot({
        path: path.join(root, "frontend", ".next-e2e", "station-comparison-ta.png"),
      });
      await page.getByLabel("காட்சி மொழி", { exact: true }).selectOption("en");
      await page.goto(origin + "/loans");
      for (const [label, value] of [
        ["Expected sale quantity (kg)", "100"],
        ["Illustrative price (INR/kg)", "20"],
        ["Production expenses (INR)", "500"],
        ["Transport and selling expenses (INR)", "100"],
      ])
        await page.getByLabel(label).fill(value);
      await page.getByRole("button", { name: "Calculate seasonal budget" }).click();
      await page.getByText(/Approximate price to cover these expenses.*₹6.00\/kg/).waitFor();
      await page.getByText(/Whole kilograms needed.*30 kg/).waitFor();
      await page.getByLabel("Illustrative price (INR/kg)").fill("0");
      await page.getByRole("button", { name: "Calculate seasonal budget" }).click();
      await page
        .getByText("Enter a positive price to calculate a break-even quantity.", { exact: true })
        .waitFor();
      const checkSchedule = page.getByText("Check a fictional schedule", { exact: true });
      await checkSchedule.focus();
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Check example format", exact: true }).click();
      await page.getByText("Payments add up to the declared total.", { exact: true }).waitFor();
      await page.getByLabel("Example schedule").selectOption("1");
      await page.getByRole("button", { name: "Check example format", exact: true }).click();
      await page.getByText("Check for a repeated or missing month.", { exact: true }).waitFor();
      await page.getByText("The payments do not add up to the declared total.", { exact: true }).waitFor();
      console.log("PASS integrated field evidence and fictional break-even positive/zero input");
      await verifyPaddyArrivals(page);
      return;
    }
    await page.getByRole("button", { name: "Crop planning", exact: true }).click();
    await page.locator("select[name=combination]").selectOption("0");
    const [yieldResponse] = await Promise.all([
      page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname.endsWith("/yield") && response.request().method() === "POST",
      ),
      page
        .getByRole("button", {
          name: "Estimate historical yield",
          exact: true,
        })
        .click(),
    ]);
    assert.equal(yieldResponse.status(), 200);
    await waitForGlobalQuota(yieldResponse, 3);
    await page.getByText("3,200 kg/ha", { exact: true }).waitFor();
    await page.getByLabel("Your sowing date").fill("2025-08-10");
    await page.getByText(/Calendar maturity estimate.*17 Jan 2026.*22 Jan 2026/).waitFor();
    await page.getByLabel("Season and variety").selectOption("kuruvai");
    await page.getByText(/outside the published window/).waitFor();
    assert.deepEqual(
      await page
        .getByLabel("Season and variety")
        .locator("option")
        .evaluateAll((options) => options.map((o) => o.value)),
      ["samba", "kuruvai"],
      "Only rice calendars belong to a registered rice farm",
    );
    await auditLayout(page, "crop-planning", page.getByLabel("Your sowing date"));
    await page.getByLabel("Your sowing date").fill("2025-06-10");
    await page.getByText(/Calendar maturity estimate/).waitFor();
    const farmWeather = page.waitForResponse(
      (response) =>
        /\/intelligence\/[^/]+\/weather$/.test(new URL(response.url()).pathname) &&
        response.request().method() === "POST" &&
        response.request().postDataJSON()?.start_date === "2025-06-10",
    );
    await page.getByRole("button", { name: "Retrieve up to 90 days of modeled weather from sowing" }).click();
    const historicalWeather = await farmWeather;
    assert.equal(historicalWeather.status(), 200);
    assert.deepEqual(historicalWeather.request().postDataJSON(), {
      start_date: "2025-06-10",
      end_date: "2025-09-07",
    });
    await page.getByRole("heading", { name: "Historical weather", exact: true }).waitFor();
    const temperatureSection = page
      .getByRole("heading", { name: "Temperature trends", exact: true })
      .first()
      .locator("..");
    const temperatures = temperatureSection.getByRole("table", { name: "Temperature trends", exact: true });
    await temperatureSection.getByText("View chart data", { exact: true }).focus();
    await page.keyboard.press("Enter");
    await temperatures.getByRole("columnheader", { name: "Minimum temperature (°C)", exact: true }).waitFor();
    await temperatures.getByRole("cell", { name: "20", exact: true }).first().waitFor();
    await page.getByText("Inspect all daily weather estimates (90)", { exact: true }).click();
    await page
      .getByRole("table", { name: "Modeled daily weather (UTC)", exact: true })
      .getByRole("rowheader", { name: "2025-09-07", exact: true })
      .waitFor();
    await page.getByText("Inspect hourly weather estimates", { exact: true }).click();
    const hourlyDate = page.getByLabel("Hourly weather date", { exact: true });
    await hourlyDate.selectOption("2025-06-10");
    await page
      .getByRole("table", { name: "Modeled hourly weather · 2025-06-10 · UTC" })
      .getByRole("cell", { name: "0", exact: true })
      .waitFor();
    await hourlyDate.selectOption("2025-09-07");
    await page
      .getByRole("table", { name: "Modeled hourly weather · 2025-09-07 · UTC" })
      .getByRole("cell", { name: "Not reported", exact: true })
      .waitFor();
    await page.goto(origin + "/loans");
    await auditLayout(page, "finance");
    await page.getByLabel("Expected sale quantity (kg)").fill("100");
    await page.getByLabel("Illustrative price (INR/kg)").fill("20");
    await page.getByLabel("Production expenses (INR)").fill("500");
    await page.getByLabel("Transport and selling expenses (INR)").fill("100");
    await page.getByRole("button", { name: "Calculate seasonal budget" }).click();
    await page.getByRole("row", { name: /Both price and quantity 20% lower.*680/ }).waitFor();
    const financeViewport = page.viewportSize();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByLabel("Display language").selectOption("ta");
    await page.getByRole("heading", { name: "எடுத்துக்காட்டுப் பதிவுகளின் முழுமை" }).waitFor();
    await page.getByRole("checkbox", { name: "கற்பனை உற்பத்திச் சுருக்கம்" }).check();
    await page.getByText(/3 உருப்படிகளில் 1 உள்ளன/).waitFor();
    await page.getByLabel("காட்சி மொழி", { exact: true }).selectOption("en");
    await page.setViewportSize(financeViewport);
    console.log(
      "PASS satellite discovery, processing, stored history, weather, soil and historical yield fixtures",
    );
    await page.goto(origin + "/marketplace");
    await auditLayout(page, "marketplace");
    await page.getByLabel("Display language").selectOption("ta");
    await page
      .getByText("பதிவான மொத்த விலைகள் 100 கிலோவுக்கான ரூபாயில் உள்ளன. விற்பனை விலைக்கு உத்தரவாதமில்லை.", {
        exact: true,
      })
      .waitFor();
    await page.getByRole("heading", { name: "சந்தை நுண்ணறிவு", exact: true }).waitFor();
    assert.equal(
      await page
        .locator("main")
        .evaluate((node) => /\?{3,}|\uFFFD|\u00e0[\u00ae\u00af]/u.test(node.innerText)),
      false,
    );
    await page.screenshot({
      path: path.join(root, "frontend", ".next-e2e", "marketplace-tamil-repaired.png"),
    });
    await page.getByLabel("காட்சி மொழி", { exact: true }).selectOption("en");
    await clickResponse(page, "Discover available commodities", "/commodity/catalogue");
    await page.getByText(/2 reported commodities/).waitFor();
    const prices = await clickResponse(page, "Retrieve AGMARKNET prices", "/commodity/prices");
    assert.equal(prices.unit, "INR/quintal");
    assert.equal(prices.records[0].modal_inr_per_kg, 24);
    await page.getByText(/Latest in this series: 2025-02-10, INR 2,400\/quintal or INR 24\/kg/).waitFor();
    await page.getByText("Observation source: Deterministic wholesale fixture", { exact: true }).waitFor();
    const secondPage = await clickResponse(page, "Retrieve next provider page", "/commodity/prices");
    assert.equal(secondPage.next_offset, null);
    const saved = await clickResponse(page, "Show saved price history", "/commodity/history");
    // The registered rice field may already have saved its paddy prices; nothing else may appear.
    assert.equal(saved.records.filter((row) => row.commodity === "Rice").length, 3);
    assert.ok(saved.records.every((row) => ["Rice", "Paddy(Common)"].includes(row.commodity)));
    await page
      .locator("select")
      .filter({ has: page.locator("option").filter({ hasText: "Fixture market" }) })
      .selectOption({ label: "Tamil Nadu / Madurai / Fixture market / Rice / Common / FAQ" });
    const stats = await clickResponse(page, "Analyse market history", "/commodity/statistics");
    assert.equal(stats.reported_dates, 2);
    await page.getByRole("region", { name: "Historical market intelligence" }).waitFor();
    const chart = page.locator(
      '[aria-label="Reported AGMARKNET modal price in INR per quintal by market date"] svg',
    );
    await chart.waitFor({ state: "visible" });
    assert.ok((await chart.boundingBox()).width > 0);
    assert.deepEqual(chartWarnings, []);
    const comparison = await clickResponse(
      page,
      "Compare same grade and variety on 2025-02-10",
      "/commodity/compare",
    );
    assert.equal(comparison.records.length, 2);
    await page
      .getByRole("list", { name: "Comparable market prices" })
      .getByText(/Second market/)
      .waitFor();
    const forecast = await clickResponse(page, "Evaluate next-day forecast", "/commodity/forecast");
    assert.equal(forecast.status, "unavailable");
    await page.getByText(forecast.reason, { exact: true }).first().waitFor();
    commodityOutage = true;
    try {
      const fallback = await clickResponse(page, "Retrieve AGMARKNET prices", "/commodity/prices");
      assert.equal(fallback.mode, "saved_fallback");
      await page
        .getByText("Live provider unavailable. Showing saved observations.", { exact: true })
        .waitFor();
      const catalogue = await clickResponse(page, "Discover available commodities", "/commodity/catalogue");
      assert.equal(catalogue.mode, "saved_fallback");
      assert.ok(catalogue.commodities.includes("Rice"));
    } finally {
      commodityOutage = false;
    }
    console.log(
      "PASS commodity ingestion, pagination, units, catalogue, saved history, analytics, comparison, unavailable forecast and provider fallback",
    );
    await page.getByRole("heading", { name: "Create a listing" }).waitFor();
    await page.locator("select[name=farmId]").selectOption({ label: "Browser field" });
    await page.getByLabel("Crop", { exact: true }).fill("Rice");
    await page.getByLabel("Quantity (kg)", { exact: true }).fill("50");
    await page.getByLabel("Listing price (INR/kg)").fill("24");
    await page.getByRole("button", { name: "Create listing" }).click();
    await page.getByRole("heading", { name: "Rice", exact: true }).waitFor();
    const trader = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    trader.setDefaultTimeout(12000);
    await trader.request.post(origin + "/api/users/register", {
      data: { name: "Browser test trader", email: "trader-" + email, password, role: "trader" },
    });
    await trader.goto(origin + "/marketplace");
    assert.equal(await trader.getByRole("heading", { name: "Create a listing" }).count(), 0);
    await trader.getByLabel("Reserve whole kilograms").fill("5");
    const reserved = await clickResponse(trader, "Reserve simulated order", "/marketplace/buy", 201);
    await trader.getByText("Rice / 5 kg / INR 120.00").waitFor();
    const cancelPath = "/marketplace/orders/" + reserved._id + "/cancel";
    await clickResponse(trader, "Cancel reservation", cancelPath);
    await trader.getByText(/^cancelled \/ /).waitFor();
    const retry = await trader.request.post(origin + "/api" + cancelPath, { headers: { Origin: origin } });
    assert.equal(retry.status(), 200, "Authenticated cancellation retry");
    const listed = await trader.request.get(origin + "/api/marketplace/all");
    assert.equal(listed.status(), 200);
    assert.equal((await listed.json()).data.find((listing) => listing.cropName === "Rice").quantity, 50);
    await trader.getByLabel("Reserve whole kilograms").fill("5");
    await clickResponse(trader, "Reserve simulated order", "/marketplace/buy", 201);
    console.log("PASS cancellation restores stock once across retry");
    await page.reload();
    await page.getByRole("button", { name: "Mark dispatched" }).click();
    await page.getByText(/^dispatched \/ /).waitFor();
    await trader.reload();
    await trader.getByRole("button", { name: "Confirm received" }).click();
    await trader.getByText(/^received \/ /).waitFor();
    console.log("PASS trader role restriction, reservation, dispatch and receipt");
    await page.goto(origin + "/auctions");
    await auditLayout(page, "auctions");
    await page.getByRole("heading", { name: "Schedule a simulated auction" }).waitFor();
    await page.locator("select[name=farmId]").selectOption({ label: "Browser field" });
    await page.getByLabel("Crop", { exact: true }).fill("Browser auction rice");
    await page.getByLabel("Quantity (kg)", { exact: true }).fill("20");
    await page.getByLabel("Starting lot bid (INR)").fill("100");
    const localDate = (date) =>
      new Date(date - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    await page.getByLabel("Local start time").fill(localDate(Date.now() - 120000));
    await page.getByLabel("Local end time").fill(localDate(Date.now() + 3600000));
    await page.getByRole("button", { name: "Schedule simulation" }).click();
    await page.getByRole("heading", { name: /Browser auction rice/ }).waitFor();
    await trader.goto(origin + "/auctions");
    await trader.getByLabel("Lot bid (INR)", { exact: true }).fill("110");
    await trader.getByRole("button", { name: "Record simulated bid" }).click();
    await trader.getByText("₹110", { exact: true }).waitFor();
    await page.goto(origin + "/action-rooms");
    await auditLayout(page, "action-rooms");
    await page.getByLabel("Title", { exact: true }).fill("Browser planning");
    await page.getByLabel("Start time", { exact: true }).fill(localDate(Date.now() + 1800000));
    await page.getByRole("button", { name: "Create room" }).click();
    await page.getByRole("button", { name: "Browser planning", exact: true }).click();
    await page.getByLabel("Task title", { exact: true }).fill("Review field notes");
    await page.locator("select[name=assignee]").selectOption({ label: "Browser test farmer" });
    await page.getByRole("button", { name: "Assign task" }).click();
    await page.getByRole("button", { name: "Start task" }).click();
    await page.getByRole("button", { name: "Complete task" }).click();
    await page.getByText(/Review field notes.*completed/).waitFor();
    await page.getByLabel("Display language").selectOption("ta");
    const tamilTasks = page.getByRole("list", { name: "ஒதுக்கப்பட்ட பணிகள்" });
    await tamilTasks.getByText("முடிந்தது", { exact: true }).waitFor();
    assert.equal(await page.locator("main").evaluate((node) => /\?{3,}/.test(node.innerText)), false);
    await page.getByLabel("காட்சி மொழி", { exact: true }).selectOption("en");
    await page.getByLabel("Meeting title").fill("Browser meeting");
    await page.getByLabel("Meeting start").fill(localDate(Date.now() + 1800000));
    await page.getByLabel("Meeting end").fill(localDate(Date.now() + 3600000));
    await page.getByRole("button", { name: "Create meeting" }).click();
    await page.getByRole("button", { name: "Browser meeting", exact: true }).click();
    await page.getByRole("heading", { name: "Browser meeting" }).waitFor();
    await auditLayout(page, "meeting", page.getByRole("heading", { name: "Browser meeting" }));
    console.log("PASS auction creation and bid, room task transitions, and meeting creation");
    assert.equal(await trader.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    console.log("PASS monitoring unavailable state, marketplace, auctions and mobile layout");
    const beforeRecovery = await page.request.get(origin + "/api/users/me");
    assert.equal(beforeRecovery.status(), 200);
    await waitForGlobalQuota(beforeRecovery, 65);
    await page.goto(origin + "/login");
    await auditLayout(page, "login");
    await page.getByRole("link", { name: "Forgot your password?" }).click();
    await page.waitForURL("**/forgot-password");
    await auditLayout(page, "forgot-password");
    await page.getByRole("heading", { name: "Recover your account" }).waitFor();
    const resetEmail = page.getByLabel("Email address");
    await resetEmail.fill(email);
    assert.equal(
      await resetEmail.evaluate((el) => el.validity.valid),
      true,
      "Recovery input should pass browser validation",
    );
    const pending = page.waitForResponse((res) => res.url().endsWith("/api/users/forgot-password"), {
      timeout: 8000,
    });
    await resetEmail.press("Enter");
    assert.equal((await pending).status(), 202);
    const section = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Recover your account" }) });
    const feedback = section.getByRole("status").or(section.getByRole("alert"));
    await feedback.waitFor({ timeout: 10000 });
    assert.match(await feedback.textContent(), /If an eligible account exists/i);
    console.log("PASS recovery navigation and request");
    await page.goto(await recoveryLink(email, "reset-password"));
    await auditLayout(page, "reset-password");
    const newPassword = randomBytes(18).toString("hex");
    await page.getByLabel("New password", { exact: true }).fill(newPassword);
    await page.getByLabel("Confirm password").fill(newPassword);
    await page.getByRole("button", { name: "Reset Password" }).click();
    await page.getByText("Password reset successfully. Please sign in.").waitFor();
    await page.goto(origin + "/login");
    await page.locator("input[type=email]").fill(email);
    await page.locator("input[type=password]").fill(newPassword);
    await page.locator("button[type=submit]").click();
    await page.getByText("Welcome, Browser test farmer").waitFor();
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole("button", { name: "Sign Out", exact: true }).click();
    await page.waitForURL("**/login");
    assert.equal(
      (await page.context().cookies()).some((item) => item.name === "agrisphere_session"),
      false,
    );
    console.log("PASS Mailpit password reset, new-password login and individual sign-out");
    // Sign the farmer back in after individual logout.
    await page.locator("input[type=email]").fill(email);
    await page.locator("input[type=password]").fill(newPassword);
    await page.locator("button[type=submit]").click();
    await page.getByText("Welcome, Browser test farmer").waitFor();

    // Verify real notifications generated by earlier workflows.
    const beforeResponse = await page.request.get(origin + "/api/notifications");
    assert.equal(beforeResponse.status(), 200);
    const before = (await beforeResponse.json()).data;

    assert.ok(before.length > 0, "Farmer must have notifications");
    assert.ok(
      before.some((item) => !item.isRead),
      "Expected unread notifications",
    );
    assert.ok(before.some((item) => item.message.includes("A simulated order was reserved")));
    assert.ok(before.some((item) => item.message.includes("A simulated bid was recorded")));

    await page.getByRole("button", { name: "Notifications", exact: true }).click();
    const inbox = page.getByRole("region", { name: "Notifications" });

    await inbox.getByText(/New$/).first().waitFor({ state: "visible" });

    const readResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/notifications/read") && response.request().method() === "PUT",
    );

    await inbox.getByRole("button", { name: "Mark all as read" }).click();
    assert.equal((await readResponse).status(), 200);

    await inbox.getByText(/New$/).first().waitFor({ state: "hidden" });

    const afterResponse = await page.request.get(origin + "/api/notifications");
    assert.equal(afterResponse.status(), 200);
    const after = (await afterResponse.json()).data;

    assert.equal(after.length, before.length);
    assert.ok(after.every((item) => item.isRead === true));

    // This suite shares one IP. Start the reload phase in a fresh global quota window when needed.
    await waitForGlobalQuota(afterResponse, 24);

    // Confirm read status survives a page reload.
    const reloadStatuses = [];
    const observeReload = (response) => {
      const pathname = new URL(response.url()).pathname;
      if (pathname === "/api/users/me" || pathname === "/api/notifications")
        reloadStatuses.push([pathname, response.status()]);
    };
    page.on("response", observeReload);
    const [reloadedProfile] = await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === "/api/users/me"),
      page.reload(),
    ]);
    assert.equal(reloadedProfile.status(), 200, "Authenticated profile after reload");
    assert.equal((await reloadedProfile.json()).data.name, "Browser test farmer");
    try {
      await page.getByRole("link", { name: "Browser test farmer", exact: true }).waitFor();
    } catch (error) {
      console.error("Profile/notification response statuses on reload:", reloadStatuses);
      throw error;
    } finally {
      page.off("response", observeReload);
    }
    const persisted = await clickResponse(page, "Notifications", "/notifications");
    assert.equal(persisted.length, before.length);
    assert.ok(persisted.every((item) => item.isRead === true));

    const reopened = page.getByRole("region", { name: "Notifications" });
    await reopened.getByText(persisted[0].message, { exact: true }).first().waitFor();
    assert.equal(await reopened.getByText(/New$/).count(), 0);

    console.log("PASS real notifications, mark as read and persisted read status");
    await trader.goto(origin + "/settings");
    await trader.getByRole("button", { name: "Account Security" }).click();
    trader.once("dialog", (dialog) => void dialog.accept());
    await trader.getByRole("button", { name: "Sign Out Everywhere" }).click();
    await trader.waitForURL("**/login");
    assert.equal((await trader.request.get(origin + "/api/users/me")).status(), 401);
    console.log("PASS notification read and account-wide logout");

    await page.goto(origin + "/monitoring");
    await page.locator("select[name=monitoringFarm]").selectOption({ label: "Browser field" });
    await page.getByRole("button", { name: "Satellite intelligence", exact: true }).click();
    const selectedFarm = await page.locator("select[name=monitoringFarm]").inputValue();
    const budget = await page.request.post(origin + "/api/intelligence/" + selectedFarm + "/soil", {
      headers: { Origin: origin },
      data: {},
    });
    assert.ok([200, 429].includes(budget.status()));
    await waitForGlobalQuota(budget, 7);
    const enabled = await clickResponse(
      page,
      "Enable collection for this farm",
      "/satellite/collection",
      200,
      "PUT",
    );
    assert.equal(enabled.enabled, true);
    assert.equal(enabled.sensor, "sentinel-2");
    await page
      .getByText(enabled.active ? "Processing · sentinel-2" : "Scheduled · sentinel-2", { exact: true })
      .waitFor();
    await clickResponse(page, "Pause collection", "/satellite/collection", 200, "PUT");
    await page.getByText("Paused · sentinel-2", { exact: true }).waitFor();
    const reenabled = await clickResponse(page, "Resume collection", "/satellite/collection", 200, "PUT");
    assert.equal(reenabled.enabled, true);
    await page
      .getByText(reenabled.active ? "Processing · sentinel-2" : "Scheduled · sentinel-2", { exact: true })
      .waitFor();
    assert.equal(
      (await clickResponse(page, "Pause collection", "/satellite/collection", 200, "PUT")).enabled,
      false,
    );
    console.log("PASS farm-owner satellite collection controls");
    await page.getByRole("button", { name: "Open satellite imagery", exact: true }).click();
    await page.getByLabel("Map layer", { exact: true }).selectOption("NDMI");
    const spatial = page.locator("img.leaflet-image-layer").filter({ visible: true });
    await spatial.waitFor();
    await page.waitForFunction(() =>
      [...document.querySelectorAll("img.leaflet-image-layer")].some(
        (img) => img.complete && img.naturalWidth === 2 && img.src.includes("/NDMI?"),
      ),
    );
    const activeMap = page.getByRole("region", { name: "Selected acquisition map", exact: true });
    await activeMap.getByRole("button", { name: "Reference basemap", exact: true }).click();
    await activeMap.getByText("Reference basemap hidden.", { exact: true }).waitFor();
    assert.equal(await activeMap.locator("img.leaflet-image-layer").count(), 1);
    await page.getByRole("button", { name: "Fit map to field" }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("heading", { name: "Satellite imagery and index maps" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(root, "frontend", ".next-e2e", "satellite-spatial-mobile.png") });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole("heading", { name: "Satellite imagery and index maps" }).scrollIntoViewIfNeeded();
    await page.screenshot({
      path: path.join(root, "frontend", ".next-e2e", "satellite-spatial-desktop.png"),
    });
    console.log("PASS persisted satellite NDMI overlay, layer choice and fit-to-field");
    const earlier = page.getByLabel("Compare with an earlier acquisition", { exact: true });
    await earlier
      .locator("option")
      .filter({ hasText: secondAcquisition.item_id })
      .waitFor({ state: "attached" });
    await earlier.selectOption({ index: 1 });
    const compare = page.getByRole("region", { name: "Earlier acquisition map", exact: true });
    await compare.locator("img.leaflet-image-layer").waitFor();
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll("img.leaflet-image-layer")].filter(
          (img) => img.complete && img.naturalWidth === 2 && img.src.includes("/NDMI?"),
        ).length === 2,
    );
    const comparisonTable = page.getByRole("table", { name: "NDMI · Acquisition comparison" });
    assert.equal(await comparisonTable.getByRole("rowheader").count(), 2);
    if (await page.evaluate(() => document.fullscreenEnabled)) {
      const expand = page.getByRole("button", { name: "Open full-screen maps" });
      await expand.press("Enter");
      await page.waitForFunction(() => !!document.fullscreenElement);
      assert.equal(
        await page.evaluate(
          () => document.fullscreenElement.querySelectorAll("img.leaflet-image-layer").length,
        ),
        2,
      );
      await page.screenshot({ path: path.join(root, "frontend", ".next-e2e", "satellite-fullscreen.png") });
      await page.getByRole("button", { name: "Exit full-screen maps" }).press("Enter");
      await page.waitForFunction(() => !document.fullscreenElement);
      await expand.waitFor();
      assert.equal(await expand.evaluate((button) => button === document.activeElement), true);
      console.log("PASS keyboard satellite full screen, retained overlays and focus return");
    }
    await auditLayout(
      page,
      "satellite-comparison",
      page.getByRole("region", { name: "Selected acquisition map", exact: true }),
    );
    await earlier.selectOption("");
    await compare.waitFor({ state: "detached" });
    console.log("PASS same-sensor chronological satellite comparison and both authorized overlays");

    const timeline = page.getByRole("navigation", { name: "Saved acquisition timeline", exact: true });
    assert.equal(await timeline.getByRole("button").count(), 2);
    const savedAcquisition = page.getByLabel("Saved acquisition", { exact: true });
    const lastAcquisition = await savedAcquisition.locator("option").last().getAttribute("value");
    await timeline.getByRole("button").last().press("Enter");
    assert.equal(await savedAcquisition.inputValue(), lastAcquisition);
    await timeline.getByRole("button").first().press("Enter");
    assert.equal(await timeline.getByRole("button", { pressed: true }).count(), 1);
    const guide = page.locator(".vision-reading-note");
    await guide.locator("summary").press("Enter");
    assert.equal(await guide.getAttribute("open"), "");
    await guide.locator("p").waitFor();
    await guide.locator("summary").press("Enter");
    await page.getByLabel("Workspace detail").selectOption("farmer");
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.experience === "farmer");
    assert.equal(await page.getByLabel("Workspace detail").inputValue(), "farmer");
    await page.getByLabel("Workspace detail").selectOption("professional");
    assert.deepEqual(renderingErrors, [], "No hydration errors or uncaught browser exceptions");
    console.log(
      "PASS keyboard acquisition timeline, expandable reading guide, persisted farmer mode and clean browser rendering",
    );

    if (smallFieldPath) await verifySmallField(page, api, startApi, apiEnv);

    if (process.env.AGRISPHERE_PREMIUM_REVIEW === "1") {
      const { premiumReview } = await import("./premium-review.mjs");
      await premiumReview({ page, root, mongo, farmId: selectedFarm, auditLayout });
      assert.deepEqual(renderingErrors, []);
    }
  } finally {
    await browser.close();
  }
}

test()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    for (const child of children.reverse()) killTestChild(child);
    if (science.listening) await new Promise((resolve) => science.close(resolve));
    if (!/^agrisphere_test_[a-f0-9]{16}$/.test(name)) return;
    try {
      const connection = await mongoose
        .createConnection(mongo, { serverSelectionTimeoutMS: 4000 })
        .asPromise();
      try {
        if (connection.name === name) {
          await connection.dropDatabase();
          console.log("PASS isolated browser fixture database cleanup");
        }
      } finally {
        await connection.close();
      }
    } catch (error) {
      console.error("Isolated test database cleanup failed:", error.name, error.code || "");
      process.exitCode = 1;
    }
  });
