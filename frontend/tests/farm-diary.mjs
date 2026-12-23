import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

export async function farmDiaryAcceptance(page, origin, root) {
  const result = await page.request.post(origin + "/api/farms/add", {
    headers: { Origin: origin },
    data: {
      farmName: "Diary browser field",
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
  });
  assert.equal(result.status(), 201);
  const farm = (await result.json()).data;
  await page.goto(origin + "/farms");
  const diary = page.getByRole("region", { name: "Farm diary and accounts", exact: true });
  await diary.waitFor();
  const geographyResponse = page.waitForResponse((r) => r.url().endsWith("/lifecycle/geography"));
  await diary.getByText("Field geography and boundary corrections", { exact: true }).click();
  const geographicResult = await geographyResponse;
  assert.equal(geographicResult.status(), 200);
  const geographicState = (await geographicResult.json()).data;
  assert.equal(geographicState.editable, true);
  await diary
    .getByLabel("Corrected boundary: longitude, latitude per line", { exact: true })
    .fill("78,10\n78.0021,10\n78.0021,10.002\n78,10.002");
  let boundarySaved = page.waitForResponse(
    (r) => r.url().endsWith("/lifecycle/boundary") && r.request().method() === "PATCH",
  );
  await diary.getByRole("button", { name: "Save boundary correction", exact: true }).click();
  assert.equal((await boundarySaved).status(), 200);
  await diary.getByText("Boundary correction saved with its previous version.", { exact: true }).waitFor();
  await diary.getByText("Register a plot within this field", { exact: true }).click();
  await diary.getByLabel("Plot name", { exact: true }).fill("North plot");
  await diary
    .getByLabel("Boundary: one longitude, latitude pair per line", { exact: true })
    .fill("78.0001,10.0001\n78.0009,10.0001\n78.0009,10.0009\n78.0001,10.0009");
  let pending = page.waitForResponse(
    (r) => r.url().endsWith("/lifecycle/plots") && r.request().method() === "POST",
  );
  await diary.getByRole("button", { name: "Save plot", exact: true }).click();
  assert.equal((await pending).status(), 201);
  await diary
    .getByRole("option", { name: /North plot/ })
    .first()
    .waitFor({ state: "attached" });
  const persisted = (await (await page.request.get(`${origin}/api/farms/${farm._id}/lifecycle`)).json()).data;
  assert.equal(persisted.plots.length, 1);
  await diary.getByText("Field geography and boundary corrections", { exact: true }).click();
  await diary
    .getByText(
      "This field has saved spatial or season evidence. Preserve its original boundary; register a corrected field separately to avoid changing the meaning of past measurements.",
      { exact: true },
    )
    .waitFor();
  await diary
    .locator("select[name=plotId]")
    .locator("option")
    .filter({ hasText: "North plot" })
    .waitFor({ state: "attached" });
  await diary.getByLabel("Season name", { exact: true }).fill("Browser Samba");
  await diary.getByLabel("Season starts", { exact: true }).fill("2025-11-01");
  await diary.locator("select[name=plotId]").selectOption(persisted.plots[0]._id);
  await diary.getByLabel("Crop, variety — one crop per line", { exact: true }).fill("Rice, Farmer variety");
  pending = page.waitForResponse(
    (r) => r.url().endsWith("/lifecycle/seasons") && r.request().method() === "POST",
  );
  await diary.getByRole("button", { name: "Save season", exact: true }).click();
  const response = await pending;
  assert.equal(response.status(), 201);
  const season = (await response.json()).data;
  await diary
    .getByLabel("Season history", { exact: true })
    .locator(`option[value="${season._id}"]`)
    .waitFor({ state: "attached" });
  await diary.getByLabel("Season history", { exact: true }).selectOption(season._id);
  await diary.getByRole("heading", { name: "Add a dated record", exact: true }).waitFor();
  await diary.getByText("Connect this season to field evidence", { exact: true }).click();
  await diary.getByLabel("Actual planting date", { exact: true }).fill("2025-11-01");
  await diary
    .getByLabel("Confirmed stage lengths: initial, development, mid, late (days)", { exact: true })
    .fill("20,30,40,30");
  pending = page.waitForResponse((r) => r.url().endsWith("/crop-context") && r.request().method() === "PUT");
  await diary.getByRole("button", { name: "Save season crop context", exact: true }).click();
  assert.equal((await pending).status(), 200);
  await diary
    .getByLabel("Imagery start date (within this season, up to 180 days)", { exact: true })
    .fill("2025-11-01");
  await diary.getByLabel("Imagery end date", { exact: true }).fill("2025-11-10");
  pending = page.waitForResponse(
    (r) => r.url().includes("/lifecycle/plots/") && r.url().endsWith("/satellite/search"),
  );
  await diary.getByRole("button", { name: "Find genuine imagery for this plot", exact: true }).click();
  assert.equal((await pending).status(), 200);
  pending = page.waitForResponse(
    (r) => r.url().includes("/lifecycle/plots/") && r.url().endsWith("/satellite/process"),
  );
  await diary.getByRole("button", { name: "Process this plot", exact: true }).click();
  assert.equal((await pending).status(), 200);
  const plotImage = diary.getByAltText("Private plot NDVI preview; missing pixels are transparent", {
    exact: true,
  });
  await plotImage.waitFor();
  await plotImage.evaluate((image) => image.decode());
  assert.equal(await plotImage.evaluate((image) => image.naturalWidth), 2);
  async function record(kind, amount, quantity) {
    await diary.getByLabel("Record type", { exact: true }).selectOption(kind);
    if (amount !== undefined) await diary.getByLabel("Actual amount (INR)", { exact: true }).fill(amount);
    if (quantity !== undefined) await diary.getByLabel("Quantity", { exact: true }).fill(quantity);
    await diary
      .getByLabel("What happened?", { exact: true })
      .fill("Browser fixture entry, not an observed farm outcome");
    const done = page.waitForResponse((r) => r.url().endsWith("/events") && r.request().method() === "POST");
    await diary.getByRole("button", { name: "Save record", exact: true }).click();
    assert.equal((await done).status(), 201);
  }
  await record("expense", "120.50");
  await diary.getByText("Attach a private field photo", { exact: true }).click();
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nGNgAAKeKPP/DOIzlP6bi/P8BwAeGATGiFr/QgAAAABJRU5ErkJggg==",
    "base64",
  );
  pending = page.waitForResponse((r) => r.url().endsWith("/photo") && r.request().method() === "POST");
  await diary
    .getByLabel("Photo for this record", { exact: true })
    .setInputFiles({ name: "isolated-test-photo.png", mimeType: "image/png", buffer: png });
  assert.equal((await pending).status(), 201);
  const photo = diary.getByRole("img", { name: "Owner-uploaded field photo; not a diagnosis", exact: true });
  await photo.waitFor();
  await photo.evaluate((img) => img.decode());
  assert.equal(await photo.evaluate((img) => img.naturalWidth), 2);
  await diary
    .getByText(
      "Partial records: gross and net margins are withheld until you close the season and confirm all costs and receipts.",
      { exact: true },
    )
    .waitFor();
  await record("harvest", undefined, "10");
  await record("sale", "200.00", "8");
  const details = await page.request.get(`${origin}/api/farms/${farm._id}/lifecycle/seasons/${season._id}`);
  const current = (await details.json()).data;
  assert.equal(current.summary.expensePaise, 12050);
  assert.equal(current.summary.receiptPaise, 20000);
  assert.equal(current.summary.netMarginPaise, null);
  await diary.getByText("Close season and confirm accounting completeness", { exact: true }).click();
  await diary
    .getByLabel("All expenses, including allocated fixed costs, are recorded", { exact: true })
    .check();
  await diary.getByLabel("All season receipts are recorded once", { exact: true }).check();
  pending = page.waitForResponse((r) => r.url().endsWith("/close") && r.request().method() === "POST");
  await diary.getByRole("button", { name: "Close this season", exact: true }).click();
  const closed = await pending;
  assert.equal(closed.status(), 200);
  assert.equal((await closed.json()).data.summary.netMarginPaise, 7950);
  await diary.getByRole("heading", { name: "Add a dated record", exact: true }).waitFor({ state: "hidden" });
  await diary.getByText("Explore a hypothetical sales scenario", { exact: true }).click();
  await diary.getByLabel("Hypothetical sale quantity (kg)", { exact: true }).fill("10");
  await diary.getByLabel("Hypothetical price (INR/kg)", { exact: true }).fill("30");
  await diary.getByText(/Hypothetical proceeds less recorded expenses:.*179.50/).waitFor();
  assert.equal(
    (await (await page.request.get(`${origin}/api/farms/${farm._id}/lifecycle/seasons/${season._id}`)).json())
      .data.summary.receiptPaise,
    20000,
    "Scenario must not become actual income",
  );
  await diary.getByText("Start or record a crop season", { exact: true }).click();
  await diary.getByLabel("Season name", { exact: true }).fill("Next rotation plan");
  await diary.getByLabel("Season starts", { exact: true }).fill("2027-01-01");
  await diary.locator("select[name=plotId]").selectOption(persisted.plots[0]._id);
  await diary
    .getByLabel("Crop, variety — one crop per line", { exact: true })
    .fill("Black gram, Farmer choice");
  await diary.locator("select[name=previousSeasonId]").selectOption(season._id);
  pending = page.waitForResponse(
    (r) => r.url().endsWith("/lifecycle/seasons") && r.request().method() === "POST",
  );
  await diary.getByRole("button", { name: "Save season", exact: true }).click();
  const plannedResponse = await pending;
  assert.equal(plannedResponse.status(), 201);
  const planned = (await plannedResponse.json()).data;
  assert.equal(planned.previousSeasonId, season._id);
  await diary
    .getByLabel("Season history", { exact: true })
    .locator(`option[value="${planned._id}"]`)
    .waitFor({ state: "attached" });
  let release, entered;
  const held = new Promise((resolve) => (release = resolve)),
    requested = new Promise((resolve) => (entered = resolve));
  const pattern = "**/lifecycle/seasons/" + planned._id;
  await page.route(pattern, async (route) => {
    entered();
    await held;
    await route.continue();
  });
  await diary.getByLabel("Season history", { exact: true }).selectOption(planned._id);
  await requested;
  assert.equal(
    await diary.getByRole("heading", { name: "Browser Samba", exact: true }).count(),
    0,
    "Old season must not remain actionable while new season loads",
  );
  release();
  await diary.getByRole("heading", { name: "Next rotation plan", exact: true }).waitFor();
  await page.unroute(pattern);
  await diary.getByLabel("Season history", { exact: true }).selectOption(season._id);
  await diary.getByRole("heading", { name: "Browser Samba", exact: true }).waitFor();
  await page.setViewportSize({ width: 1280, height: 900 });
  await diary.screenshot({ path: path.join(root, "frontend", ".next-e2e", "farm-diary-en-1280.png") });
  await page.getByLabel("Display language", { exact: true }).selectOption("ta");
  const tamil = page.getByRole("region", { name: "பண்ணைக் குறிப்பேடும் கணக்குகளும்", exact: true });
  await tamil.waitFor();
  const downloadPending = page.waitForEvent("download");
  await tamil.getByRole("button", { name: "அறிக்கையைப் பதிவிறக்கவும் (CSV)", exact: true }).click();
  const download = await downloadPending;
  const csv = await readFile(await download.path(), "utf8");
  assert.ok(csv.includes("செலவுகள் முழுமையானதா"));
  assert.ok(csv.includes("7950"));
  assert.ok(csv.includes("Browser fixture entry"));
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await tamil.screenshot({ path: path.join(root, "frontend", ".next-e2e", "farm-diary-ta-390.png") });
  await page.reload();
  await page.getByRole("region", { name: "பண்ணைக் குறிப்பேடும் கணக்குகளும்", exact: true }).waitFor();
  await page
    .getByRole("combobox")
    .filter({ has: page.locator('option[value="ta"]') })
    .selectOption("en");
  await page.goto(origin + "/dashboard");
  await page.getByRole("heading", { name: "Diary browser field", exact: true }).waitFor();
  const overviewField = page.getByLabel("Field for this overview");
  if (await overviewField.count()) await overviewField.selectOption(farm._id);
  await page.getByRole("button", { name: "Check weather and recent imagery", exact: true }).click();
  const seasons = page.getByLabel("Choose a recorded season");
  await seasons.selectOption(season._id);
  const accounts = page.locator(".vision-season-snapshot");
  for (const amount of ["120.50", "200.00", "79.50"])
    assert.ok(
      (await accounts.innerText()).includes(amount),
      "Dashboard displays persisted complete-season account: " + amount,
    );
  await seasons.selectOption(planned._id);
  await accounts.getByText("Withheld: incomplete records", { exact: true }).waitFor();
  await seasons.selectOption(season._id);
  await page
    .getByRole("combobox")
    .filter({ has: page.locator('option[value="ta"]') })
    .selectOption("ta");
  await accounts.screenshot({
    path: path.join(root, "frontend", ".next-e2e", "dashboard-season-ta-390.png"),
  });
  assert.ok((await accounts.innerText()).includes("79.50"));
  console.log(
    "PASS real Mongo-backed diary UI: plot, seasons/rotation, photo, costs/harvest/sale, gated margins, separate scenarios, stale-selection guard, Tamil CSV, reload, 390/1280 px; selected dashboard season accounts and incomplete-margin withholding",
  );
}
