const mongoose = require("mongoose");

const DeliverySchema = new mongoose.Schema(
  {
    id: String,
    status: { type: String, enum: ["pending", "processing", "sent", "failed"] },
    encrypted: String,
    expiresAt: Date,
    nextAttemptAt: Date,
    attempts: Number,
    lease: String,
    leaseUntil: Date,
    finishedAt: Date,
  },
  { _id: false },
);
const OutboxSchema = new mongoose.Schema(
  { verification: DeliverySchema, reset: DeliverySchema },
  { _id: false },
);

const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ["farmer", "trader", "bank", "admin", "superadmin"],
      required: true,
    },
    phone: {
      type: String,
      default: "",
    },
    district: {
      type: String,
      default: "Madurai",
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    buyerPreference: {
      type: new mongoose.Schema(
        {
          enabled: Boolean,
          businessName: String,
          crop: String,
          cropKey: String,
          district: String,
          districtKey: String,
          minimumKg: Number,
          grade: { type: String, enum: ["A", "B", "C"] },
        },
        { _id: false },
      ),
      select: false,
    },
    mailOutbox: { type: OutboxSchema, select: false },
    emailVerificationHash: {
      type: String,
      select: false,
    },
    emailVerificationExpires: {
      type: Date,
      select: false,
    },
    passwordResetHash: {
      type: String,
      select: false,
    },
    passwordResetExpires: {
      type: Date,
      select: false,
    },

    tokenVersion: {
      type: Number,
      default: 0,
    },
    notificationPreferences: {
      email: {
        type: Boolean,
        default: true,
      },
    },
  },
  { timestamps: true },
);

UserSchema.index(
  { "buyerPreference.cropKey": 1, "buyerPreference.districtKey": 1, "buyerPreference.minimumKg": 1 },
  { sparse: true },
);
for (const kind of ["verification", "reset"]) {
  const path = "mailOutbox." + kind;
  UserSchema.index({ [path + ".status"]: 1, [path + ".nextAttemptAt"]: 1 }, { sparse: true });
  UserSchema.index({ [path + ".finishedAt"]: 1 }, { sparse: true });
}
module.exports = mongoose.model("User", UserSchema);
