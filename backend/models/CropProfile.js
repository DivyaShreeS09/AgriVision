const mongoose = require("mongoose");

const schema = new mongoose.Schema(
  {
    farmId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Farm",
      required: true,
      unique: true,
    },
    crop: {
      type: String,
      required: true,
      maxlength: 80,
    },
    plantingDate: {
      type: String,
      required: true,
    },
    stageDurations: {
      type: [Number],
      required: true,
      validate: {
        validator: (values) =>
          values.length === 4 &&
          values.every((n) => Number.isInteger(n) && n >= 1 && n <= 365) &&
          values.reduce((a, b) => a + b, 0) <= 550,
        message: "Invalid crop stage durations",
      },
    },
    variety: {
      type: String,
      default: "",
      maxlength: 100,
    },
    floodedRiceReference: { type: Boolean, default: false },
    source: {
      type: String,
      enum: ["farmer_confirmed"],
      default: "farmer_confirmed",
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("CropProfile", schema);
