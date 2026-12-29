require("dotenv").config({ quiet: true });

const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const mongoose = require("mongoose");
const http = require("http");
const { Server } = require("socket.io");

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error("A secure JWT_SECRET is required");
}

if (!process.env.MONGO_URI) {
  throw new Error("MONGO_URI is required");
}

if (process.env.NODE_ENV === "production") {
  if ((process.env.INTELLIGENCE_API_KEY || "").length < 32)
    throw new Error("Production requires internal intelligence authentication");
  const appUrl = new URL(process.env.APP_URL || "http://localhost");
  if (appUrl.protocol !== "https:" || process.env.EMAIL_MODE === "mailpit")
    throw new Error("Production requires an HTTPS app URL and a non-Mailpit email mode");
  if (process.env.EMAIL_ENABLED === "true" && (process.env.RECOVERY_OUTBOX_KEY || "").length < 32)
    throw new Error("Production recovery requires a separate stable encryption key");
}
const app = express();
// Render terminates HTTPS at one trusted reverse proxy. Keep local defaults.
if (process.env.RENDER === "true") app.set("trust proxy", 1);
const server = http.createServer(app);

const allowedOrigins = [
  ...(process.env.NODE_ENV === "production"
    ? [new URL(process.env.APP_URL).origin]
    : ["http://localhost:3000", "http://127.0.0.1:3000"]),
  ...(process.env.APP_ORIGINS || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean),
];

const io = new Server(server, {
  allowRequest: (req, callback) =>
    callback(null, !req.headers.origin || allowedOrigins.includes(req.headers.origin)),
  maxHttpBufferSize: 4096,
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
    credentials: true,
  },
});

app.use(helmet());
app.use(require("./middleware/visitorAddress").visitorAddress);
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (
    !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
    ((origin && !allowedOrigins.includes(origin)) || (!origin && req.headers.cookie))
  )
    return res.status(403).json({ success: false, message: "Untrusted request origin" });
  next();
});
app.use(
  "/api",
  require("express-rate-limit").rateLimit({
    windowMs: 60000,
    limit: 180,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: {
      success: false,
      message: "Too many API requests. Try again later.",
    },
  }),
);
app.use(express.json({ limit: "1mb" }));

app.use((req, res, next) => {
  req.io = io;
  next();
});

app.use("/api/users", require("./routes/userRoutes"));
app.use("/api/farms", require("./routes/farmRoutes"));
app.use("/api/intelligence", require("./routes/intelligenceRoutes"));
app.use("/api/sensors", require("./routes/sensorRoutes"));
app.use("/api/crop-cases", require("./routes/cropCaseRoutes"));
app.use("/api/cooperative-lots", require("./routes/cooperativeRoutes"));
app.use("/api/planning", require("./routes/planningRoutes"));
app.use("/api/assistant", require("./routes/assistantRoutes"));
app.use("/api/meetings", require("./routes/meetingRoutes"));
app.use("/api/marketplace", require("./routes/marketplaceRoutes"));
app.use("/api/buyer-matching", require("./routes/buyerRoutes"));
app.use("/api/analytics", require("./routes/analyticsRoutes"));
app.use("/api/auctions", require("./routes/auctionRoutes"));
app.use("/api/action-rooms", require("./routes/actionRoomRoutes"));
app.use("/api/notifications", require("./routes/notificationRoutes"));

app.use("/api/loans", (req, res) => {
  res.status(503).json({
    message: "Loan simulation temporarily disabled for review",
  });
});

app.get("/", (req, res) => {
  res.send("AgriVision Backend API Running");
});

/** Free hosting stops idle services. A visitor opening the site starts both before they are needed. */
let sciencePinged = 0;
function wakeScience() {
  if (Date.now() - sciencePinged < 60000) return;
  sciencePinged = Date.now();
  fetch(new URL("/health", process.env.INTELLIGENCE_URL || "http://127.0.0.1:8000"), {
    redirect: "error",
    signal: AbortSignal.timeout(60000),
  })
    .then((response) => response.body?.cancel())
    .catch(() => {});
}
app.get(["/health", "/api/health"], (req, res) => {
  if (req.path === "/api/health") wakeScience();
  const ready = mongoose.connection.readyState === 1;

  res.status(ready ? 200 : 503).json({
    service: "AgriVision Backend",
    status: ready ? "healthy" : "unavailable",
    database: ready ? "connected" : "disconnected",
    // The recovery page says so before anyone enters an address.
    account_email: process.env.EMAIL_ENABLED === "true",
    ...(process.env.ACCEPTANCE_DATABASE ? { acceptance_mode: true } : {}),
  });
});

require("./services/realtime").configure(io);

app.use((req, res) => res.status(404).json({ success: false, message: "Route not found" }));
app.use(require("./middleware/errorMiddleware"));

let stopWorkers = [];

async function start() {
  const port = Number(process.env.PORT || 5000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid backend port");
  const acceptanceDatabase = process.env.ACCEPTANCE_DATABASE;
  if (acceptanceDatabase && !/^agrivision_test_[a-f0-9]{16}$/.test(acceptanceDatabase)) {
    throw new Error("Acceptance database must use a unique agrivision_test_ name");
  }
  const mongoUri = acceptanceDatabase
    ? process.env.ACCEPTANCE_MONGO_URI || process.env.MONGO_URI
    : process.env.MONGO_URI;
  await mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: 5000,
    ...(acceptanceDatabase ? { dbName: acceptanceDatabase } : {}),
  });

  console.log("MongoDB Connected Successfully");

  try {
    // Do not accept lifecycle writes before their idempotency/plot-slot indexes exist.
    await Promise.all([
      require("./models/ProviderSnapshot").init(),
      require("./models/FarmPlot").init(),
      require("./models/FarmSeason").init(),
    ]);
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, process.env.HOST || "127.0.0.1", () => {
        server.off("error", reject);
        resolve();
      });
    });
  } catch (error) {
    await mongoose.disconnect();
    throw error;
  }
  stopWorkers = [
    require("./services/ingestionRecovery").startIngestionRecovery(),
    require("./services/recoveryOutbox").startRecoveryWorker(),
    require("./services/satelliteCollection").startSatelliteCollection(),
    require("./services/farmTwin").startFarmTwinWorker(),
    require("./services/officialAlerts").startAlertWorker(),
  ];
  console.log(`AgriVision backend listening on port ${port}`);
  const science = process.env.INTELLIGENCE_URL || "http://127.0.0.1:8000";
  void fetch(new URL("/health", science), { redirect: "error", signal: AbortSignal.timeout(60000) })
    .then((response) => response.json())
    .catch(() => null)
    .then((health) => {
      if (health?.service !== "AgriVision intelligence")
        console.warn(
          "The AgriVision science service did not answer at INTELLIGENCE_URL. Weather, soil, satellite and market data will be unavailable until it runs there.",
        );
    });
}

async function stop() {
  const drains = stopWorkers.splice(0).map((stopWorker) => stopWorker());
  await Promise.all([...drains, new Promise((resolve) => io.close(resolve))]);
  await mongoose.disconnect();
}

if (require.main === module) {
  let stopping = false;
  const started = start();
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => process.exit(1), 65000);
    deadline.unref();
    started.then(stop).then(
      () => process.exit(0),
      () => process.exit(1),
    );
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  started.catch((error) => {
    console.error(
      error.code === "EADDRINUSE"
        ? "AgriVision backend port is already in use."
        : "AgriVision backend startup failed. Verify local database and configuration.",
    );
    process.exit(1);
  });
}

module.exports = { app, server, io, start, stop };
