const test = require("node:test");
const assert = require("node:assert/strict");
const { decodePreview, layerNames } = require("../services/satelliteObservations");
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nGNgAAKeKPP/DOIzlP6bi/P8BwAeGATGiFr/QgAAAABJRU5ErkJggg==";

function preview() {
  return {
    version: "web-mercator-nearest-v1",
    crs: "EPSG:32644",
    affine: [20, 0, 100, 0, -20, 100],
    display_crs: "EPSG:3857",
    bounds: [78, 9, 78.001, 9.001],
    width: 2,
    height: 2,
    source_width: 2,
    source_height: 2,
    native_band_m: { red: 10, green: 10, blue: 10, nir: 10, swir16: 20 },
    layers: Object.fromEntries(layerNames.map((name) => [name, png])),
  };
}

test("Spatial payload enforces layer completeness, dimensions and byte budgets", () => {
  const valid = preview();
  assert.equal(Object.keys(decodePreview(valid).layers).length, 8);
  assert.throws(() => decodePreview({ ...valid, width: 193 }), { status: 502 });
  assert.throws(() => decodePreview({ ...valid, height: 1 }), { status: 502 });
  assert.throws(() => decodePreview({ ...valid, bounds: [78, 9, 77, 10] }), { status: 502 });
  const padded = Buffer.concat([Buffer.from(png, "base64"), Buffer.alloc(155000)]).toString("base64");
  assert.throws(() => decodePreview({ ...valid, layers: { ...valid.layers, RGB: padded } }), { status: 502 });
  delete valid.layers.NDMI;
  assert.throws(() => decodePreview(valid), { status: 502 });
});
