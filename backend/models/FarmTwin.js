const { Schema, model } = require("mongoose");

const schema = new Schema(
  {
    _id: { type: Schema.Types.ObjectId, ref: "Farm" },
    monitoring: { type: Boolean, default: false },
    nextRunAt: Date,
    eventDueAt: Date,
    evidenceVersion: { type: Number, default: 0 },
    processedEvidenceVersion: { type: Number, default: 0 },
    evidenceEvents: Schema.Types.Mixed,
    signals: Schema.Types.Mixed,
    rainfall: Schema.Types.Mixed,
    planAlerts: { type: Boolean, default: false },
    planAlertEmail: { type: Boolean, default: false },
    pendingAlert: Schema.Types.Mixed,
    lastPlanAlertAt: Date,
    run: Schema.Types.Mixed,
    recentRequests: { type: [String], default: [] },
    checkpoint: Schema.Types.Mixed,
    snapshot: Schema.Types.Mixed,
    timeline: { type: [Schema.Types.Mixed], default: [] },
    plan: Schema.Types.Mixed,
    history: { type: [Schema.Types.Mixed], default: [] },
    notes: { type: [Schema.Types.Mixed], default: [] },
    outcomes: { type: [Schema.Types.Mixed], default: [] },
    radarProducts: { type: [Schema.Types.Mixed], default: [], select: false },
  },
  { timestamps: true },
);
schema.index({ "run.status": 1, "run.availableAt": 1 });
schema.index({ monitoring: 1, nextRunAt: 1 });
schema.index({ monitoring: 1, eventDueAt: 1 });
for (const kind of ["weather", "water", "market"])
  schema.index({ monitoring: 1, ["signals." + kind + ".expiresAt"]: 1 });
schema.index({ "pendingAlert.dueAt": 1 });
module.exports = model("FarmTwin", schema);
