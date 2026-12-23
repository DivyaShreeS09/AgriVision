// WGS84 order: longitude, latitude. Area is a spherical geodesic estimate.
const { z } = require("zod");
const lng = z.number().finite().min(-180).max(180),
  lat = z.number().finite().min(-85).max(85);
const point = z.tuple([lng, lat]);
const farmSchema = z
  .object({
    farmName: z.string().trim().min(1).max(120),
    location: z.object({ lng, lat }).strict(),
    boundaries: z.array(point).min(3).max(500),
    cropType: z.string().trim().min(1).max(80),
    soilType: z.string().trim().max(80).optional(),
    district: z.string().trim().max(80).optional(),
    area: z.number().finite().nonnegative().optional(),
  })
  .strict();
function cross(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}
function on(a, b, p) {
  return (
    Math.abs(cross(a, b, p)) < 1e-12 &&
    p[0] >= Math.min(a[0], b[0]) - 1e-12 &&
    p[0] <= Math.max(a[0], b[0]) + 1e-12 &&
    p[1] >= Math.min(a[1], b[1]) - 1e-12 &&
    p[1] <= Math.max(a[1], b[1]) + 1e-12
  );
}
function intersects(a, b, c, d) {
  return (
    (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) ||
    on(a, b, c) ||
    on(a, b, d) ||
    on(c, d, a) ||
    on(c, d, b)
  );
}
function inside(ring, p) {
  let hit = false;
  for (let i = 0, j = ring.length - 2; i < ring.length - 1; j = i++) {
    const a = ring[i],
      b = ring[j];
    if (on(a, b, p)) return true;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0])
      hit = !hit;
  }
  return hit;
}
function geometry(input, location) {
  const ring = input.map((p) => [...p]);
  if (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) ring.push([...ring[0]]);
  const vertices = ring.slice(0, -1);
  if (new Set(vertices.map((p) => p.join(","))).size !== vertices.length || vertices.length < 3)
    throw new Error("Polygon has duplicate vertices");
  const xs = vertices.map((p) => p[0]),
    ys = vertices.map((p) => p[1]);
  if (Math.max(...xs) - Math.min(...xs) > 2 || Math.max(...ys) - Math.min(...ys) > 2)
    throw new Error("Farm extent exceeds two degrees; split the boundary");
  for (let i = 0; i < ring.length - 1; i++)
    for (let j = i + 1; j < ring.length - 1; j++) {
      if (j === i + 1 || (i === 0 && j === ring.length - 2)) continue;
      if (intersects(ring[i], ring[i + 1], ring[j], ring[j + 1])) throw new Error("Polygon self-intersects");
    }
  for (let i = 0; i < vertices.length; i++)
    if (
      Math.abs(
        cross(
          vertices[(i + vertices.length - 1) % vertices.length],
          vertices[i],
          vertices[(i + 1) % vertices.length],
        ),
      ) < 1e-14
    )
      throw new Error("Polygon has degenerate edges");
  const rad = Math.PI / 180;
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++)
    sum +=
      (ring[i + 1][0] - ring[i][0]) * rad * (2 + Math.sin(ring[i][1] * rad) + Math.sin(ring[i + 1][1] * rad));
  const areaHectares = (Math.abs(sum) * 6371008.8 ** 2) / 2 / 10000;
  if (areaHectares < 0.0001 || areaHectares > 100000)
    throw new Error("Farm area must be between 1 square metre and 100000 hectares");
  if (!inside(ring, [location.lng, location.lat]))
    throw new Error("Location must lie within the farm boundary");
  return {
    boundaries: { type: "Polygon", coordinates: [ring] },
    area: areaHectares,
    areaUnit: "hectares",
    areaSource: "boundary_geodesic_estimate",
  };
}
module.exports = { farmSchema, geometry, inside };
