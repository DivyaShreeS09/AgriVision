const { createHash, timingSafeEqual } = require("node:crypto");
const { isIP } = require("node:net");

const digest = (value) => createHash("sha256").update(value).digest();
const fingerprint = /^[a-f0-9]{64}$/;

/**
 * The website forwards every visitor's request from its own servers, so without help all visitors
 * share one rate limit. The website proves itself with a secret whose SHA-256 the API holds; only then is the visitor
 * address it reports used. Every other caller keeps the address of its own connection.
 */
function visitorAddress(req, _res, next) {
  const expected = process.env.PROXY_SECRET_SHA256 || "";
  const offered = req.get("X-AgriVision-Proxy-Secret") || "";
  const address = req.get("X-AgriVision-Visitor") || "";
  delete req.headers["x-agrivision-proxy-secret"];
  delete req.headers["x-agrivision-visitor"];
  if (
    fingerprint.test(expected) &&
    isIP(address) &&
    timingSafeEqual(digest(offered), Buffer.from(expected, "hex"))
  )
    Object.defineProperty(req, "ip", { value: address, configurable: true });
  next();
}

module.exports = { visitorAddress };
