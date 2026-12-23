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
