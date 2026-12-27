const mongoose = require("mongoose");
// Counts language-model questions per Indian day, for everyone and for each account. No question text is kept.
module.exports = mongoose.model(
  "AssistantUsage",
  new mongoose.Schema({
    _id: String,
    questions: { type: Number, default: 0 },
    expiresAt: { type: Date, expires: 0 },
  }),
);
