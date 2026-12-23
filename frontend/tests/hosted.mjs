// Actual hosted smoke checks. No provider fixtures, account creation, or private data.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir, readdir } from "node:fs/promises";
const base = process.env.HOSTED_APP_URL;
assert.ok(base?.startsWith("https://"), "Set HOSTED_APP_URL to the actual HTTPS deployment");
const entries = await readdir(new URL("../src/app/", import.meta.url), { withFileTypes: true });
const routes = ["/"];
for (const entry of entries.filter((row) => row.isDirectory())) {
  try {
    if ((await readdir(new URL(`../src/app/${entry.name}/`, import.meta.url))).includes("page.tsx"))
      routes.push("/" + entry.name);
  } catch {}
}
const output = new URL("../.next-e2e/hosted/", import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "msedge", headless: true });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on("pageerror", (error) => errors.push(error.message));
  for (const route of routes) {
    const start = Date.now();
    const response = await page.goto(base + route, { waitUntil: "domcontentloaded", timeout: 90000 });
    assert.equal(response.status(), 200, route);
    console.log(JSON.stringify({ route, http: response.status(), navigation_ms: Date.now() - start }));
  }
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const language of ["en", "ta"]) {
      for (const route of ["/", "/login", "/register"]) {
        await page.goto(base + route, { waitUntil: "networkidle", timeout: 90000 });
        await page.getByRole("combobox").first().selectOption(language);
        await page.waitForFunction((lang) => document.documentElement.lang === lang, language);
        assert.ok(
          !/\uFFFD|\u00e0[\u00ae\u00af]|\?{3,}/u.test(await page.locator("body").innerText()),
          "Corrupt rendered text",
        );
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          "Horizontal overflow",
        );
        if (route !== "/") {
          assert.ok(await page.locator("input[type=email]").isVisible());
          assert.ok(await page.locator("input[type=password]").first().isVisible());
        }
        await page.screenshot({
          path: new URL(`${route.slice(1) || "landing"}-${language}-${width}.png`, output).pathname.replace(
            /^\/([A-Za-z]:)/,
            "$1",
          ),
          fullPage: true,
        });
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForFunction((lang) => document.documentElement.lang === lang, language);
        console.log(JSON.stringify({ route, width, language, rendering: "passed", preference: "persisted" }));
      }
    }
  }
  const response = await page.request.get(base + "/api/users/me", { timeout: 120000 });
  console.log(JSON.stringify({ unauthenticated_api_http: response.status(), expected: 401 }));
  assert.deepEqual(errors, [], "Browser JavaScript exceptions");
  assert.equal(response.status(), 401, "Hosted backend authentication is not available");
} finally {
  await browser.close();
}
