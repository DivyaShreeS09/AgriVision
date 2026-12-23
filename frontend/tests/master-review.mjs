import assert from "node:assert/strict";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";

// Runs against the already authenticated, isolated saved-image replay. No provider writes.
export async function masterReview({ page, root }) {
  const output = path.join(root, "frontend/.next-e2e/master-review");
  await mkdir(output, { recursive: true });
  const evidence = { obstruction: [], landing: [], financial: [] };
  const drawer = page.getByRole("complementary", {
    name: /Mobile navigation|\u0b95\u0bc8\u0baa\u0bc7\u0b9a\u0bbf/,
  });
  // Earlier registration checks may leave the responsive drawer open on desktop.
  await page.setViewportSize({ width: 390, height: 900 });
  if (await drawer.isVisible()) {
    await drawer.locator("button[aria-label]").last().click();
    await drawer.waitFor({ state: "detached" });
  }
  const images = page.locator(".vision-acquisition-maps img.leaflet-image-layer");
  const scrollRaster = async () => {
    await images.first().scrollIntoViewIfNeeded();
    await page.evaluate(() => {
      const image = document.querySelector(".vision-acquisition-maps img.leaflet-image-layer");
      const delta = image.getBoundingClientRect().top - 25;
      let parent = image.parentElement;
      while (parent) {
        if (
          parent.scrollHeight > parent.clientHeight &&
          ["auto", "scroll"].includes(getComputedStyle(parent).overflowY)
        ) {
          parent.scrollBy({ top: delta, behavior: "instant" });
          return;
        }
        parent = parent.parentElement;
      }
      window.scrollBy({ top: delta, behavior: "instant" });
    });
  };
  // Pointer events on scientific pixels are normally disabled. Enable them only during
  // this hit test, otherwise a visually overlapping raster could give a false pass.
  const topbarWins = () =>
    page.evaluate(() => {
      const image = document.querySelector(".vision-acquisition-maps img.leaflet-image-layer");
      const header = document.querySelector(".vision-topbar");
      const a = image.getBoundingClientRect(),
        b = header.getBoundingClientRect();
      const left = Math.max(a.left, b.left),
        right = Math.min(a.right, b.right);
      const top = Math.max(a.top, b.top),
        bottom = Math.min(a.bottom, b.bottom);
      if (right <= left || bottom <= top) return { intersects: false, wins: false };
      const before = image.style.pointerEvents;
      image.style.pointerEvents = "auto";
      const target = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
      image.style.pointerEvents = before;
      const chain = [];
      let parent = image;
      while (parent) {
        const css = getComputedStyle(parent);
        if (css.zIndex !== "auto" || css.transform !== "none" || css.isolation === "isolate")
          chain.push({
            tag: parent.tagName,
            cls: parent.className?.baseVal ?? parent.className,
            z: css.zIndex,
            isolation: css.isolation,
            transform: css.transform,
          });
        parent = parent.parentElement;
      }
      return {
        intersects: true,
        wins: header.contains(target),
        target: target?.tagName,
        cls: target?.className,
        chain,
      };
    });
  for (const mode of ["farmer", "professional"]) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page
      .getByRole("combobox")
      .filter({ has: page.locator('option[value="professional"]') })
      .selectOption(mode);
    for (const language of ["en", "ta"]) {
      await page
        .getByRole("combobox")
        .filter({ has: page.locator('option[value="ta"]') })
        .selectOption(language);
      for (const dark of [false, true]) {
        if ((await page.evaluate(() => document.documentElement.classList.contains("dark"))) !== dark)
          await page
            .locator("button")
            .filter({ has: page.locator("svg.lucide-sun,svg.lucide-moon") })
            .click();
        await page.setViewportSize({ width: 390, height: 900 });
        await scrollRaster();
        const result = await topbarWins();
        if (!result.wins) {
          console.log("Obstruction failure:", JSON.stringify(result));
          await page.screenshot({ path: path.join(output, "obstruction-failure.png") });
        }
        assert.ok(result.intersects, "Raster must really intersect the fixed header for this regression");
        assert.ok(result.wins, "Saved raster must remain below navigation");
        evidence.obstruction.push({ mode, language, dark, ...result });
        await page.screenshot({
          path: path.join(output, `raster-${mode}-${language}-${dark ? "dark" : "light"}.png`),
        });
        // Menu must open above the map and close by keyboard with focus restored.
        const open = page.getByRole("button", {
          name: /^Open navigation$|^\u0bb5\u0bb4\u0bbf\u0b9a\u0bc6\u0bb2\u0bc1\u0ba4\u0bcd\u0ba4\u0bb2\u0bc8\u0ba4\u0bcd/,
        });
        await open.click();
        await page
          .getByRole("complementary", { name: /Mobile navigation|\u0b95\u0bc8\u0baa\u0bc7\u0b9a\u0bbf/ })
          .waitFor();
        await page.waitForFunction(() =>
          document.querySelector("aside[aria-label]")?.contains(document.activeElement),
        );
        await page.keyboard.press("Tab");
        assert.ok(
          await drawer.evaluate((element) => element.contains(document.activeElement)),
          "Tab remains within navigation",
        );
        await page.keyboard.press("Escape");
        await drawer.waitFor({ state: "detached" });
        await open.waitFor();
        assert.ok(await open.evaluate((el) => el === document.activeElement), "Menu restores keyboard focus");
        const notices = page.locator(".vision-notifications");
        await notices.click();
        const noticePanel = page.locator(".vision-topbar section[aria-label]");
        await noticePanel.waitFor();
        assert.ok(
          await noticePanel.evaluate((element) => {
            const box = element.getBoundingClientRect();
            return (
              box.left >= 0 &&
              box.right <= innerWidth &&
              element.contains(
                document.elementFromPoint(box.left + box.width / 2, box.top + Math.min(20, box.height / 2)),
              )
            );
          }),
          "Notifications remain inside viewport and above saved map pixels",
        );
        await notices.press("Enter");
        await noticePanel.waitFor({ state: "detached" });
        const expand = page.locator(".vision-satellite-studio>div").first().getByRole("button");
        await expand.press("Enter");
        await page.waitForFunction(() => !!document.fullscreenElement);
        evidence.obstruction.at(-1).fullscreenWidths = [];
        for (const width of [320, 390, 768, 1024, 1280, 1440, 1920]) {
          await page.setViewportSize({ width, height: 900 });
          await page.evaluate(() => document.fullscreenElement.scrollTo({ top: 0, behavior: "instant" }));
          const canvas = await page
            .locator(".vision-acquisition-maps .leaflet-container")
            .first()
            .boundingBox();
          assert.ok(
            canvas.y < 405,
            `${mode}/${language}/${width}: full-screen canvas ${canvas.y} must remain visible`,
          );
          assert.equal(await images.count(), 2);
          assert.equal(await page.locator(".vision-acquisition-maps time[datetime]").count(), 2);
          assert.ok(await page.evaluate(() => document.fullscreenElement.scrollWidth <= innerWidth + 1));
          evidence.obstruction.at(-1).fullscreenWidths.push({ width, canvasTop: canvas.y });
          if ([320, 390, 1280].includes(width))
            await page.screenshot({
              path: path.join(
                output,
                `fullscreen-${mode}-${language}-${dark ? "dark" : "light"}-${width}.png`,
              ),
            });
        }
        await expand.press("Enter");
        await page.waitForFunction(() => !document.fullscreenElement);
      }
      await page.setViewportSize({ width: 1280, height: 900 });
    }
  }
  await page
    .getByRole("combobox")
    .filter({ has: page.locator('option[value="ta"]') })
    .selectOption("en");
  // Negative control: the assertion must detect the original class of stacking defect.
  await page.setViewportSize({ width: 390, height: 900 });
  await scrollRaster();
  await images.first().evaluate((el) => (el.closest(".agri-map-frame").style.zIndex = "100000"));
  try {
    assert.equal((await topbarWins()).wins, false, "Regression guard must reject a raised map");
  } finally {
    await images.first().evaluate((el) => (el.closest(".agri-map-frame").style.zIndex = ""));
  }
  const layouts = page.getByRole("group", { name: "Comparison layout", exact: true });
  await layouts.getByRole("button", { name: "Larger maps", exact: true }).click();
  let maps = page.locator(".vision-acquisition-maps .leaflet-container");
  let boxes = await maps.evaluateAll((nodes) =>
    nodes.map((node) => {
      const r = node.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width };
    }),
  );
  assert.ok(boxes[1].y > boxes[0].y, "Larger maps stack vertically on mobile");
  await layouts.getByRole("button", { name: "Side by side", exact: true }).click();
  boxes = await maps.evaluateAll((nodes) =>
    nodes.map((node) => {
      const r = node.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width };
    }),
  );
  assert.ok(
    Math.abs(boxes[0].y - boxes[1].y) < 65 && boxes[1].x > boxes[0].x,
    "Paired maps retain both acquisition columns",
  );
  assert.equal(await images.count(), 2);
  await page.setViewportSize({ width: 1280, height: 900 });
  assert.equal(await layouts.isVisible(), false, "Mobile layout control is hidden on desktop");
  console.log(
    "PASS real raster/header intersection in both modes, languages and themes; negative control; mobile comparison and menu focus",
  );

  // A hung tile request must resolve to an honest bounded status, not indefinite loading.
  const held = [];
  await page.route("https://tile.openstreetmap.org/**", (route) => {
    held.push(route);
  });
  try {
    const frame = page.locator(".vision-acquisition-maps .agri-map-frame").first();
    await frame.getByRole("button", { name: "Reference basemap", exact: true }).click();
    await frame.getByRole("button", { name: "Reference basemap", exact: true }).click();
    await frame
      .getByText("Basemap response timed out. Saved layers and field boundaries remain available.", {
        exact: true,
      })
      .waitFor({ timeout: 18000 });
    assert.ok(held.length > 0, "Timeout must be exercised with actual pending tile requests");
    assert.equal(await images.count(), 2);
    assert.ok(
      (await frame.locator("path.leaflet-interactive").count()) > 0,
      "Boundary survives failed basemap",
    );
    await frame.getByRole("button", { name: "Retry basemap", exact: true }).waitFor();
    await frame.screenshot({ path: path.join(output, "basemap-timeout.png") });
    evidence.basemap = { pendingRequests: held.length, timeoutMs: 12000, savedLayers: 2 };
  } finally {
    await Promise.all(held.map((route) => route.abort().catch(() => {})));
    await page.unroute("https://tile.openstreetmap.org/**");
  }
  console.log("PASS bounded real basemap timeout retains saved pixels and boundary");

  await page.goto("http://localhost:3100/loans");
  for (const [label, value] of [
    ["Expected sale quantity (kg)", "1000"],
    ["Illustrative price (INR/kg)", "30"],
    ["Production expenses (INR)", "20000"],
    ["Transport and selling expenses (INR)", "2000"],
  ])
    await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByText("Area, additional costs and assumptions", { exact: true }).click();
  for (const [field, value] of [
    ["quantityChange", "20"],
    ["priceChange", "10"],
    ["costChange", "5"],
  ])
    await page.locator(`input[name=${field}]`).fill(value);
  await page.getByRole("button", { name: "Calculate seasonal budget", exact: true }).click();
  const chart = page.locator(".vision-scenario-chart");
  for (const amount of ["1,500", "8,000", "18,700"])
    assert.ok((await chart.innerText()).includes(amount), "User-entered scenario arithmetic: " + amount);
  evidence.financial = {
    hypothetical: true,
    quantity: 1000,
    price: 30,
    costs: 22000,
    quantityChangePercent: 20,
    priceChangePercent: 10,
    costChangePercent: 5,
    margins: [-1500, 8000, 18700],
  };
  await chart.screenshot({ path: path.join(output, "distinct-scenarios.png") });
  console.log("PASS distinct educational scenario arithmetic, no real financial transaction");

  await page.goto("http://localhost:3100/marketplace");
  const archive = JSON.parse(
    await readFile(path.join(root, "frontend/src/data/tamil-nadu-market.json"), "utf8"),
  );
  const crop = archive.commodities.find((row) => row.id === "paddy-common");
  await page.getByLabel("Archived commodity").selectOption(crop.id);
  await page.getByText("Chart source table and reporting coverage", { exact: true }).click();
  const source = page.getByRole("region", {
    name: "Historical price and arrivals chart source",
    exact: true,
  });
  const expected = crop.markets.reduce((count, market) => count + market.months.length, 0);
  assert.equal(
    await source.locator("tbody tr").count(),
    expected,
    "One row per genuine market/month, no fabricated observations",
  );
  const first = crop.markets[0];
  await page.getByLabel("Archived market").selectOption(first.id);
  assert.equal(
    await source.locator("tbody tr").count(),
    first.months.length,
    "Market filter changes source data",
  );
  const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
  for (const [index, record] of [...first.months].reverse().entries()) {
    const cells = await source.locator("tbody tr").nth(index).getByRole("cell").allTextContents();
    assert.equal(
      cells[2],
      record.medianTonnes == null ? "Unavailable" : number.format(record.medianTonnes),
      "Exact monthly arrivals, no missing-as-zero substitution",
    );
    assert.equal(cells[3], String(record.days));
    assert.equal(cells[4], String(record.priceDays));
  }
  evidence.market = {
    source: archive.sourceUrl,
    sourceThrough: archive.sourceThrough,
    crop: crop.id,
    market: first.id,
    rows: first.months.length,
    unit: "monthly median tonnes/day, not traded volume",
  };
  await page.locator(".vision-market-charts").screenshot({ path: path.join(output, "market-history.png") });
  console.log("PASS genuine monthly market chart source, coverage and filtering");

  const browser = page.context().browser();
  for (const fail of [false, true]) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 900 },
      reducedMotion: "reduce",
    });
    if (fail)
      await context.route("**/*", (route) =>
        /cinema/i.test(route.request().url()) ? route.abort() : route.continue(),
      );
    try {
      const story = await context.newPage();
      const rendering = [];
      story.on("console", (message) => {
        if (/hydrat|server rendered HTML/i.test(message.text())) rendering.push(message.text());
      });
      story.on("pageerror", (error) => rendering.push(error.message));
      await story.goto("http://localhost:3100/");
      await story.getByRole("heading", { level: 1 }).waitFor();
      await story
        .locator("#field-story")
        .evaluate((element) =>
          element.closest("section").scrollIntoView({ behavior: "instant", block: "start" }),
        );
      if (fail) {
        await story
          .getByText("Landscape photograph unavailable. All tools remain accessible.", { exact: true })
          .waitFor();
        await story
          .getByText("Photograph unavailable. The field workflow remains below.", { exact: true })
          .waitFor();
      } else {
        await story.waitForFunction(() => {
          const photos = [...document.images].filter((img) => /cinema/i.test(img.src));
          return photos.length === 5 && photos.slice(0, 1).concat(photos.filter((img) => /planting/.test(img.src))).every((img) => img.complete && img.naturalWidth > 0);
        });
      }
      assert.ok(
        await story
          .getByRole("heading", { name: "From field records to selling decisions", exact: true })
          .isVisible(),
      );
      const resources = await story.evaluate(() =>
        performance
          .getEntriesByType("resource")
          .filter((row) => /cinema/i.test(row.name))
          .map((row) => ({ name: row.name, duration: row.duration, transferSize: row.transferSize })),
      );
      evidence.landing.push({ failureInjected: fail, reducedMotion: true, resources });
      await story.screenshot({ path: path.join(output, `landing-story-${fail ? "failure" : "loaded"}.png`) });
      assert.deepEqual(rendering, [], "Reduced-motion landing must hydrate without errors");
    } finally {
      await context.close();
    }
  }
  await writeFile(path.join(output, "evidence.json"), JSON.stringify(evidence, null, 2), "utf8");
  console.log(
    "PASS loaded and failed landing photography with reduced motion; original measured resource entries retained",
  );
}
