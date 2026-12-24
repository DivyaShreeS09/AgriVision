const test = require("node:test");
const assert = require("node:assert/strict");

const { cropWaterAssessment, cropStageWindow, validDate, stageAt } = require("../services/cropWater");

function input() {
  return {
    crop: "Tomato",
    plantingDate: "2026-11-01",
    stageDurations: [30, 40, 40, 25],
    daily: {
      time: ["2026-11-30", "2026-12-01"],
      precipitation_sum: [0, 2],
      et0_fao_evapotranspiration: [4, 4],
    },
  };
}

test("Flooded-rice reference requires a selected scenario and uses FAO stage coefficients", () => {
  const input = {
    crop: "Paddy",
    plantingDate: "2026-01-01",
    stageDurations: [2, 2, 2, 2],
    daily: {
      time: Array.from({ length: 8 }, (_, index) => `2026-01-0${index + 1}`),
      precipitation_sum: Array(8).fill(0),
      et0_fao_evapotranspiration: Array(8).fill(4),
    },
  };
  assert.equal(cropWaterAssessment(input).status, "unavailable");
  const result = cropWaterAssessment({ ...input, floodedRiceReference: true });
  assert.equal(result.status, "available");
  assert.match(result.source, /FAO-56/);
  assert.deepEqual(
    result.daily.map((row) => row.coefficient),
    [1.05, 1.05, 1.05, 1.125, 1.2, 1.2, 1.2, 1.05],
  );
  assert.equal(result.crop_et_mm, 35.7);
  assert.match(result.limitations.join(" "), /seepage/);
});

test("Crop stage changes at the correct boundary", () => {
  assert.equal(stageAt(29, [30, 40, 40, 25]), 0);
  assert.equal(stageAt(30, [30, 40, 40, 25]), 1);
  assert.equal(stageAt(135, [30, 40, 40, 25]), -1);
});

test("Crop-stage window is calendar-based and ends the day before transition", () => {
  assert.deepEqual(cropStageWindow("2026-11-01", [30, 40, 40, 25], "2026-12-01"), {
    stage: "Development",
    days_after_planting: 30,
    stage_start: "2026-12-01",
    stage_end: "2027-01-09",
  });
  assert.equal(cropStageWindow("2026-11-01", [30, 40, 40, 25], "2026-10-31"), null);
  assert.equal(cropStageWindow("2026-11-01", [0, 40, 40, 25], "2026-12-01"), null);
});

test("Period ET and water balance are rounded only after aggregation", () => {
  const data = input();
  data.daily.et0_fao_evapotranspiration = [4.009, 4.007];
  const result = cropWaterAssessment(data);
  assert.deepEqual(
    result.daily.map((row) => row.crop_et_mm),
    [1.8, 3.01],
  );
  assert.equal(result.crop_et_mm, 4.81);
  data.daily.et0_fao_evapotranspiration = [4.009, 4.0055];
  assert.equal(cropWaterAssessment(data).crop_et_mm, 4.81);
});
test("Water demand uses crop and stage coefficients", () => {
  const result = cropWaterAssessment(input());

  assert.equal(result.status, "available");
  assert.equal(result.daily[0].crop_et_mm, 1.8);
  assert.equal(result.daily[1].crop_et_mm, 3);
  assert.equal(result.crop_et_mm, 4.8);
  assert.equal(result.rainfall_mm, 2);
  assert.equal(result.rainfall_minus_crop_et_mm, -2.8);
});

test("Unsupported crop is not assigned invented coefficients", () => {
  const data = input();
  data.crop = "Unknown crop";

  assert.equal(cropWaterAssessment(data).status, "unavailable");
});

test("Missing rainfall cannot be interpreted as zero", () => {
  const data = input();
  data.daily.precipitation_sum[0] = null;

  assert.equal(cropWaterAssessment(data).status, "unavailable");
});

test("Reject missing weather dates", () => {
  const data = input();
  data.daily.time[1] = "2026-12-03";

  assert.equal(cropWaterAssessment(data).status, "unavailable");
});

test("Reject impossible planting date", () => {
  assert.equal(validDate("2026-02-30"), false);
});

test("Crop dates outside the growing period are excluded", () => {
  const data = input();
  data.plantingDate = "2026-12-01";

  const result = cropWaterAssessment(data);

  assert.equal(result.covered_days, 1);
  assert.equal(result.requested_days, 2);
});

test("Do not estimate demand beyond crop duration", () => {
  const data = input();
  data.plantingDate = "2025-01-01";

  assert.equal(cropWaterAssessment(data).status, "unavailable");
});

test("Crop aliases preserve the same scientific reference", () => {
  const data = input();

  data.crop = "Groundnut";
  const first = cropWaterAssessment(data);

  data.crop = "Peanut";
  const second = cropWaterAssessment(data);

  assert.equal(first.crop_et_mm, second.crop_et_mm);
});

test("Invalid crop durations are rejected", () => {
  const data = input();
  data.stageDurations = [30, -1, 40, 25];

  assert.equal(cropWaterAssessment(data).status, "unavailable");
});

test("Negative evapotranspiration is rejected", () => {
  const data = input();
  data.daily.et0_fao_evapotranspiration[0] = -1;

  assert.equal(cropWaterAssessment(data).status, "unavailable");
});
