const { inflateSync, deflateSync, crc32 } = require("node:zlib");

// Older saved pictures used red, amber and teal. The new steps run light to dark, so the lowest group no
// longer looks like a warning. Only the paint changes; the ranks and the hidden pixels stay as stored.
const steps = new Map([
  [0xb44949, 0xf0d28a],
  [0xebb741, 0x6fae8f],
  [0x147765, 0x0f5a4c],
]);

/** Repaints a stored NDVI_ZONES picture. Pictures that already use the new colours are returned unchanged. */
function zoneColours(png) {
  const width = png.readUInt32BE(16);
  const start = png.indexOf("IDAT", 8, "ascii");
  const length = png.readUInt32BE(start - 4);
  const rows = inflateSync(png.subarray(start + 4, start + 4 + length));
  const stride = 1 + width * 4;
  let changed = false;
  for (let row = 0; row < rows.length; row += stride) {
    // Our own encoder never filters rows. Anything else is left alone.
    if (rows[row] !== 0) return png;
    for (let at = row + 1; at < row + stride; at += 4) {
      const colour = rows[at + 3] && steps.get(rows.readUIntBE(at, 3));
      if (!colour) continue;
      rows.writeUIntBE(colour, at, 3);
      changed = true;
    }
  }
  if (!changed) return png;
  const body = Buffer.concat([Buffer.from("IDAT"), deflateSync(rows)]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(body.length - 4);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([png.subarray(0, start - 4), size, body, check, png.subarray(start + 8 + length)]);
}

module.exports = { zoneColours };
