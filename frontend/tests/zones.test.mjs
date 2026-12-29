import { test } from "node:test";
import assert from "node:assert/strict";
import { evidenceGrade, zoneReading } from "../src/components/maps/zoneReading.ts";

const image = (p10, p90, valid_pixels = 139, breaks = [0.67, 0.77]) => ({
  indices: { NDVI: { p10, p90, valid_pixels, valid_coverage: 1 } },
  within_field: { breaks },
});

test("parts of a field are ranked only when they differ and enough pixels are clear", () => {
  assert.deepEqual(zoneReading(image(0.59, 0.8)), { kind: "ranked", low: 0.59, high: 0.8, pale: 0.67 });
  assert.equal(zoneReading(image(0.7, 0.76)).kind, "even");
  assert.equal(zoneReading(image(0.3, 0.8, 12)).kind, "few");
  assert.equal(zoneReading({ indices: {} }).kind, "unknown");
  const half = image(0.3, 0.8);
  half.indices.NDVI.valid_coverage = 0.49;
  assert.equal(zoneReading(half).kind, "partial");
});

test("an image is graded by how much of the field it shows", () => {
  assert.equal(evidenceGrade(0.003, 40), "insufficient");
  assert.equal(evidenceGrade(1, 8), "insufficient");
  assert.equal(evidenceGrade(undefined, undefined), "insufficient");
  assert.equal(evidenceGrade(0.21, 60), "limited");
  assert.equal(evidenceGrade(0.9, 20), "limited");
  assert.equal(evidenceGrade(0.5, 30), "adequate");
});
