const test = require("node:test");
const assert = require("node:assert/strict");
const { intelligence } = require("../services/intelligenceService");

test("scientific transport permits only loopback or the exact configured HTTPS origin", async () => {
  const saved = {
    url: process.env.INTELLIGENCE_URL,
    origin: process.env.INTELLIGENCE_ALLOWED_ORIGIN,
    fetch: global.fetch,
  };
  const received = [];
  global.fetch = async (url) => {
    received.push(url.href);
    return new Response(JSON.stringify({ status: "available" }), { status: 200 });
  };
  try {
    delete process.env.INTELLIGENCE_ALLOWED_ORIGIN;
    process.env.INTELLIGENCE_URL = "http://127.0.0.1:8000";
    await intelligence("/weather");
    process.env.INTELLIGENCE_URL = "https://science.example.org";
    await assert.rejects(intelligence("/weather"));
    process.env.INTELLIGENCE_ALLOWED_ORIGIN = "https://science.example.org";
    await intelligence("/weather");
    assert.deepEqual(received, ["http://127.0.0.1:8000/weather", "https://science.example.org/weather"]);
    // The host's own error page means the service is unreachable, which lets saved evidence step in.
    const reachable = global.fetch;
    global.fetch = async () => new Response("<h1>Bad gateway</h1>", { status: 502 });
    await assert.rejects(intelligence("/weather"), { name: "TypeError" });
    global.fetch = reachable;
    for (const path of [
      "//other.example/weather",
      "/\\other.example/weather",
      "https://other.example/weather",
    ]) {
      await assert.rejects(intelligence(path));
    }
    for (const url of [
      "http://science.example.org",
      "https://science.example.org.evil.test",
      "https://user:password@science.example.org",
      "https://science.example.org/private",
      "https://science.example.org?token=example",
      "https://science.example.org#fragment",
    ]) {
      process.env.INTELLIGENCE_URL = url;
      await assert.rejects(intelligence("/weather"));
    }
  } finally {
    global.fetch = saved.fetch;
    if (saved.url === undefined) delete process.env.INTELLIGENCE_URL;
    else process.env.INTELLIGENCE_URL = saved.url;
    if (saved.origin === undefined) delete process.env.INTELLIGENCE_ALLOWED_ORIGIN;
    else process.env.INTELLIGENCE_ALLOWED_ORIGIN = saved.origin;
  }
});

test("each visitor has a separate limit, and only the website can say who is visiting", async (t) => {
  const express = require("express");
  const { rateLimit } = require("express-rate-limit");
  const { visitorAddress } = require("../middleware/visitorAddress");
  const secret = "s".repeat(40);
  const fingerprint = require("node:crypto").createHash("sha256").update(secret).digest("hex");
  const saved = process.env.PROXY_SECRET_SHA256;
  const app = express();
  app.set("trust proxy", 1);
  app.use(visitorAddress, rateLimit({ windowMs: 60000, limit: 2, legacyHeaders: false }));
  app.get("/", (req, res) => res.json(req.headers));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => {
    server.close();
    if (saved === undefined) delete process.env.PROXY_SECRET_SHA256;
    else process.env.PROXY_SECRET_SHA256 = saved;
  });
  const visit = (visitor, key, hop = "203.0.113.1") =>
    fetch(`http://127.0.0.1:${server.address().port}/`, {
      headers: {
        "X-Forwarded-For": hop,
        ...(visitor ? { "X-AgriVision-Visitor": visitor } : {}),
        ...(key ? { "X-AgriVision-Proxy-Secret": key } : {}),
      },
    });
  const statuses = async (count, ...args) => {
    const seen = [];
    for (let i = 0; i < count; i++) seen.push((await visit(...args)).status);
    return seen;
  };

  process.env.PROXY_SECRET_SHA256 = fingerprint;
  assert.deepEqual(await statuses(3, "198.51.100.1", secret), [200, 200, 429]);
  assert.deepEqual(await statuses(3, "198.51.100.2", secret), [200, 200, 429]);
  assert.deepEqual(await statuses(3, "2001:db8:1::1", secret), [200, 200, 429]);
  // One home or phone holds a whole IPv6 block, so changing the last part gains nothing.
  assert.equal((await visit("2001:db8:1::2", secret)).status, 429);

  // Invented visitors without the secret, with a wrong one, or with a bad address share the caller's own limit.
  assert.equal((await visit("198.51.100.3", null)).status, 200);
  assert.equal((await visit("198.51.100.4", "wrong")).status, 200);
  assert.equal((await visit("198.51.100.5", "wrong")).status, 429);
  assert.equal((await visit("not-an-address", secret)).status, 429);

  delete process.env.PROXY_SECRET_SHA256;
  assert.equal((await visit("198.51.100.6", "", "203.0.113.2")).status, 200);
  process.env.PROXY_SECRET_SHA256 = fingerprint;
  const seen = await (await visit("198.51.100.7", secret)).json();
  assert.equal(seen["x-agrivision-proxy-secret"], undefined);
});
