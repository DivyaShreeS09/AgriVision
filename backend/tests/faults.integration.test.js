const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { randomBytes } = require("node:crypto");
const mongoose = require("mongoose");
const origin = "http://localhost:3000";
const database = "agrivision_test_" + randomBytes(8).toString("hex");
process.env.MONGO_URI = (process.env.LIFECYCLE_TEST_MONGO || "mongodb://127.0.0.1:27017/") + database;
process.env.JWT_SECRET = randomBytes(32).toString("hex");
process.env.EMAIL_ENABLED = "false";
process.env.NODE_ENV = "development";
delete process.env.RENDER;

test("damaged replies, a stopped science service, an expired session and a lost database are reported plainly", async () => {
  let mode = "ok",
    calls = 0;
  const science = http.createServer((req, res) => {
    calls++;
    if (mode === "drops") return req.socket.destroy();
    if (mode === "page") return res.writeHead(502, { "Content-Type": "text/html" }).end("<h1>Bad gateway</h1>");
    if (mode === "cut") {
      res.writeHead(200, { "Content-Length": 500 });
      return res.write('{"status":"avail', () => req.socket.destroy());
    }
    if (mode === "list") return res.end("[1,2]");
    if (mode === "limited")
      return res
        .writeHead(503)
        .end(JSON.stringify({ reason: "The data provider is rate limiting requests.", reason_code: "provider_rate_limited" }));
    res.end(JSON.stringify({ status: "available", service: "AgriVision intelligence", data: { value: 7 } }));
  });
  await new Promise((resolve) => science.listen(0, "127.0.0.1", resolve));
  process.env.INTELLIGENCE_URL = `http://127.0.0.1:${science.address().port}`;
  const { server } = require("../server");
  try {
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 1000 });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const call = async (path, { method = "GET", body, cookie } = {}) => {
      const response = await fetch(base + path, {
        method,
        headers: { Origin: origin, "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
        ...(method === "GET" ? {} : { body: JSON.stringify(body ?? {}) }),
        signal: AbortSignal.timeout(15000),
      });
      const cookie_ = response.headers.getSetCookie().map((line) => line.split(";")[0]);
      return { status: response.status, data: await response.json(), cookie: cookie_.join("; ") };
    };
    const made = await call("/users/register", {
      method: "POST",
      body: {
        name: "Fault tester",
        role: "farmer",
        email: `${randomBytes(5).toString("hex")}@example.test`,
        password: "Isolated-test-2026",
      },
    });
    assert.equal(made.status, 201);
    const cookie = made.cookie;
    const { data: me } = await call("/users/me", { cookie });
    const { insertedId } = await mongoose.connection.collection("farms").insertOne({
      farmerId: new mongoose.Types.ObjectId(me.data.id),
      farmName: "Fault field",
      district: "Thanjavur",
      cropType: "Rice",
      location: { type: "Point", coordinates: [79.1, 10.8] },
    });
    const weather = () => call(`/intelligence/${insertedId}/weather`, { method: "POST", cookie });

    for (const fault of ["drops", "page", "cut", "list", "limited"]) {
      mode = fault;
      const reply = await weather();
      const text = JSON.stringify(reply.data);
      assert.ok(reply.status >= 500 || reply.data.data?.status === "unavailable", `${fault}: ${reply.status} ${text}`);
      assert.doesNotMatch(text, /127\.0\.0\.1|ECONN|SyntaxError|at Object|node_modules/, fault);
      assert.equal(/"value":7/.test(text), false, `${fault} never shows a number`);
      assert.equal((await call("/farms", { cookie })).data.data.length, 1, `${fault} leaves farm records readable`);
    }
    mode = "ok";
    const recovered = await weather();
    assert.equal(recovered.status, 200);
    assert.match(JSON.stringify(recovered.data), /"value":7/, "The next request works again");
    const before = calls;
    mode = "drops";
    const saved = await weather();
    assert.match(JSON.stringify(saved.data), /"value":7/, "A saved reply covers the outage");
    assert.equal(calls, before, "and the provider is not asked again while it is fresh");

    assert.equal((await call("/farms", { cookie: cookie.replace(/=.*/, "=expired") })).status, 401);

    await mongoose.disconnect();
    const lost = await call("/farms", { cookie });
    assert.equal(lost.status, 503);
    assert.doesNotMatch(JSON.stringify(lost.data), /mongo|buffering|127\.0/i);
    assert.equal((await call("/health")).status, 503);
    await mongoose.connect(process.env.MONGO_URI);
    assert.equal((await call("/farms", { cookie })).data.data.length, 1, "Records return with the database");
  } finally {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.MONGO_URI);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    science.closeAllConnections();
    science.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
