const test = require("node:test");
const assert = require("node:assert/strict");
const { deflateSync, inflateSync, crc32 } = require("node:zlib");
const { zoneColours } = require("../services/zoneColours");

function png(pixels) {
  const chunk = (kind, body) => {
    const named = Buffer.concat([Buffer.from(kind), body]);
    const out = Buffer.alloc(8 + named.length);
    out.writeUInt32BE(body.length);
    named.copy(out, 4);
    out.writeUInt32BE(crc32(named), 4 + named.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(pixels.length, 0);
  header.writeUInt32BE(1, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.from([0, ...pixels.flat()]))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const pixels = (image) => {
  const start = image.indexOf("IDAT") + 4;
  const body = image.subarray(start, start + image.readUInt32BE(start - 8));
  assert.equal(image.readUInt32BE(start + body.length), crc32(image.subarray(start - 4, start + body.length)));
  return inflateSync(body).subarray(1).toString("hex").match(/.{8}/g);
};

test("Saved zone pictures lose the warning red but keep every rank and hidden pixel", () => {
  const stored = png([
    [180, 73, 73, 255],
    [235, 183, 65, 255],
    [20, 119, 101, 255],
    [0, 0, 0, 0],
  ]);
  const shown = zoneColours(stored);
  assert.deepEqual(pixels(shown), ["f0d28aff", "6fae8fff", "0f5a4cff", "00000000"]);
  assert.equal(zoneColours(shown), shown);
});
