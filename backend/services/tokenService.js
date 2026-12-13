const crypto = require("node:crypto");

function hashToken(token) {
  return crypto
    .createHash("sha256")
    .update(token)
    .digest("hex");
}

function createToken(validityMinutes) {
  const token = crypto.randomBytes(32).toString("hex");

  return {
    token,
    hash: hashToken(token),
    expires: new Date(
      Date.now() + validityMinutes * 60 * 1000
    )
  };
}

function createLink(path, token) {
  const base = new URL(process.env.APP_URL);

  const localDevelopment =
    process.env.NODE_ENV === "development" &&
    ["localhost", "127.0.0.1"].includes(base.hostname);

  if (base.protocol !== "https:" && !localDevelopment) {
    throw new Error("Secure APP_URL required");
  }

  const url = new URL(path, base);

  url.hash = new URLSearchParams({ token }).toString();

  return url.toString();
}

module.exports = {
  hashToken,
  createToken,
  createLink
};
