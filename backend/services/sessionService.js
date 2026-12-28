const { createHash, randomUUID } = require("node:crypto");
const jwt = require("jsonwebtoken");
const RevokedSession = require("../models/RevokedSession");

const name = "agrivision_session";
// Set only while the session cookie is being renamed, so signed-in users stay signed in.
const previousName = process.env.PREVIOUS_SESSION_COOKIE;
const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  path: "/",
});
const digest = (token) => createHash("sha256").update(token).digest("hex");
const decode = (token) => jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });

function issue(res, user, { demo = false } = {}) {
  const hours = demo ? 2 : 24;
  const token = jwt.sign(
    { id: String(user._id), version: user.tokenVersion || 0, ...(demo ? { demo } : {}) },
    process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: hours + "h", jwtid: randomUUID() },
  );
  res.cookie(name, token, { ...cookieOptions(), maxAge: hours * 3600000 });
}

function clear(res) {
  res.clearCookie(name, cookieOptions());
  if (previousName) res.clearCookie(previousName, cookieOptions());
}

function read(req) {
  const entries = (req.headers.cookie || "").split(";").map((value) => value.trim());
  const value = (cookie) => entries.find((entry) => entry.startsWith(cookie + "="))?.slice(cookie.length + 1);
  return value(name) || (previousName && value(previousName)) || null;
}

async function revoke(token) {
  if (!token) return;
  let claims;
  try {
    claims = decode(token);
  } catch {
    return;
  }
  await RevokedSession.updateOne(
    { _id: digest(token) },
    { $setOnInsert: { expiresAt: new Date(claims.exp * 1000) } },
    { upsert: true },
  );
}

async function verify(token) {
  const claims = decode(token);
  if (await RevokedSession.exists({ _id: digest(token) })) throw new Error("Session revoked");
  return claims;
}

module.exports = { decode, issue, clear, read, revoke, verify };
