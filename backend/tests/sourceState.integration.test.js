const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { randomBytes } = require("node:crypto"),
  mongoose = require("mongoose");
test("a source added later can record its state beside older rows", async () => {
  const Snapshot = require("../models/ProviderSnapshot"),
    { persistentRequest } = require("../services/providerPersistence"),
    { sources } = require("../services/agriculturalSources");
  try {
    await mongoose.connect("mongodb://127.0.0.1:27017/agrivision_test_" + randomBytes(8).toString("hex"), {
      serverSelectionTimeoutMS: 4000,
    });
    await Snapshot.init();
    // Rows written by earlier versions occupy every negative position.
    await Snapshot.collection.insertMany(
      sources.map((_, i) => ({
        _id: "source:old" + i,
        kind: "source_state",
        sourceId: "old" + i,
        slot: -(i + 1),
      })),
    );
    await persistentRequest("/official-alerts", undefined, async () => ({ status: "available", alerts: [] }));
    await persistentRequest("/climatology", { longitude: 78, latitude: 10 }, async () => ({
      status: "available",
    }));
    for (const id of ["sachet", "nasa-power"])
      assert.ok((await Snapshot.findOne({ _id: "source:" + id }).lean())?.lastSuccessAt, id);
  } finally {
    if (mongoose.connection.name?.startsWith("agrivision_test_")) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
