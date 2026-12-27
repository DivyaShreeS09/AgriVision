const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");

const dbName = "agrivision_test_" + crypto.randomBytes(8).toString("hex");
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/" + dbName;
process.env.JWT_SECRET = crypto.randomBytes(32).toString("hex");
process.env.EMAIL_ENABLED = "false";
const { server } = require("../server");

const User = require("../models/User");

let base;

async function request(path, method = "GET", body, token) {
  const headers = {
    "Content-Type": "application/json",
  };

  if (token) {
    headers.Cookie = token;
    headers.Origin = "http://localhost:3000";
  }

  const response = await fetch(`${base}/api/users${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  return {
    status: response.status,
    cookie: response.headers.get("set-cookie")?.split(";")[0],
    data: await response.json(),
  };
}

test("Authentication integration workflow", async (t) => {
  const email = `test-${crypto.randomUUID()}@example.com`;
  const password = crypto.randomBytes(24).toString("hex");

  let token;

  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 4000 });
  await User.init();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = "http://127.0.0.1:" + server.address().port;

  try {
    await t.test("Register valid farmer account", async () => {
      const result = await request("/register", "POST", {
        name: "Integration Test",
        email,
        password,
        role: "farmer",
      });

      assert.equal(result.status, 201);
      assert.equal(result.data.user.role, "farmer");
      assert.ok(result.cookie);
      assert.equal(result.data.user.password, undefined);

      token = result.cookie;
    });

    await t.test("Reject duplicate registration", async () => {
      const result = await request("/register", "POST", {
        name: "Duplicate Test",
        email,
        password,
        role: "farmer",
      });

      assert.equal(result.status, 409);
    });

    await t.test("Login with valid credentials", async () => {
      const result = await request("/login", "POST", {
        email,
        password,
      });

      assert.equal(result.status, 200);
      assert.ok(result.cookie);
    });

    await t.test("Reject incorrect password", async () => {
      const result = await request("/login", "POST", {
        email,
        password: "incorrect-password",
      });

      assert.equal(result.status, 401);
    });

    await t.test("Retrieve authenticated profile", async () => {
      const result = await request("/me", "GET", undefined, token);

      assert.equal(result.status, 200);
      assert.equal(result.data.data.email, email);
      assert.equal(result.data.data.password, undefined);
    });

    await t.test("Reject unauthenticated profile request", async () => {
      const result = await request("/me");

      assert.equal(result.status, 401);
    });

    await t.test("Password recovery says email is off for every address", async () => {
      for (const email of ["nobody@example.test", "someone.else@example.test"]) {
        const result = await request("/forgot-password", "POST", { email });
        assert.equal(result.status, 503);
        assert.deepEqual(result.data, { success: false, message: "Email delivery unavailable" });
      }
    });

    await t.test("Reject invalid JWT", async () => {
      const result = await request("/me", "GET", undefined, "agrivision_session=invalid-token");

      assert.equal(result.status, 401);
    });

    await t.test("Keep and then end a session held in the previous cookie", async () => {
      const service = require.resolve("../services/sessionService");
      const load = (previous) => {
        delete require.cache[service];
        if (previous) process.env.PREVIOUS_SESSION_COOKIE = previous;
        else delete process.env.PREVIOUS_SESSION_COOKIE;
        return require(service);
      };
      const original = require.cache[service];
      const old = { headers: { cookie: "theme=dark; earlier_session=old" } };
      const both = { headers: { cookie: "earlier_session=old; agrivision_session=new" } };
      try {
        const during = load("earlier_session");
        assert.equal(during.read(old), "old");
        assert.equal(during.read(both), "new");
        const cleared = [];
        during.clear({ clearCookie: (cookie) => cleared.push(cookie) });
        assert.deepEqual(cleared, ["agrivision_session", "earlier_session"]);
        assert.equal(load().read(old), null);
      } finally {
        delete process.env.PREVIOUS_SESSION_COOKIE;
        require.cache[service] = original;
      }
    });

    await t.test("Verify password storage protection", async () => {
      const normal = await User.findOne({ email });
      const internal = await User.findOne({ email }).select("+password");

      assert.equal(normal.password, undefined);
      assert.notEqual(internal.password, password);
      assert.ok(internal.password.startsWith("$2"));
    });

    await t.test("Update profile successfully", async () => {
      const result = await request(
        "/profile",
        "PATCH",
        {
          name: "Updated Test User",
          district: "Chennai",
          phone: "",
        },
        token,
      );

      assert.equal(result.status, 200);
      assert.equal(result.data.data.name, "Updated Test User");
      assert.equal(result.data.data.district, "Chennai");

      const profile = await request("/me", "GET", undefined, token);

      assert.equal(profile.data.data.name, "Updated Test User");
      assert.equal(profile.data.data.district, "Chennai");
    });

    await t.test("Reject unauthorized profile fields", async () => {
      const result = await request(
        "/profile",
        "PATCH",
        {
          role: "superadmin",
          isVerified: true,
        },
        token,
      );

      assert.equal(result.status, 400);

      const user = await User.findOne({ email });

      assert.equal(user.role, "farmer");
      assert.equal(user.isVerified, false);
    });

    await t.test("Persist notification preferences", async () => {
      const result = await request(
        "/preferences",
        "PATCH",
        {
          email: false,
        },
        token,
      );

      assert.equal(result.status, 200);

      const user = await User.findOne({ email });

      assert.equal(user.notificationPreferences.email, false);
    });

    await t.test("Reject incorrect current password", async () => {
      const result = await request(
        "/password",
        "PATCH",
        {
          currentPassword: "incorrect-password",
          newPassword: crypto.randomBytes(24).toString("hex"),
        },
        token,
      );

      assert.equal(result.status, 400);
    });

    const newPassword = crypto.randomBytes(24).toString("hex");

    await t.test("Change password successfully", async () => {
      const result = await request(
        "/password",
        "PATCH",
        {
          currentPassword: password,
          newPassword,
        },
        token,
      );

      assert.equal(result.status, 200);
    });

    await t.test("Revoke previous JWT after password change", async () => {
      const result = await request("/me", "GET", undefined, token);

      assert.equal(result.status, 401);
    });

    await t.test("Reject old password after password change", async () => {
      const result = await request("/login", "POST", {
        email,
        password,
      });

      assert.equal(result.status, 401);
    });

    await t.test("Authenticate using new password", async () => {
      const result = await request("/login", "POST", {
        email,
        password: newPassword,
      });

      assert.equal(result.status, 200);
      assert.ok(result.cookie);

      token = result.cookie;
    });

    await t.test("Revoke all account sessions", async () => {
      const result = await request("/logout-all", "POST", undefined, token);

      assert.equal(result.status, 200);
    });

    await t.test("Reject revoked account session", async () => {
      const result = await request("/me", "GET", undefined, token);

      assert.equal(result.status, 401);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
