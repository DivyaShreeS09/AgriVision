const User = require("../models/User");
const Twin = require("../models/FarmTwin");
const { sendEmail } = require("./emailService");

const escape = (value) =>
  String(value ?? "")
    .slice(0, 400)
    .replace(
      /[&<>"']/g,
      (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char],
    );

async function deliverFarmPlanEmail(filter, farm, alert, link, deliver = sendEmail) {
  if (
    !alert.emailEligible ||
    process.env.FARM_PLAN_EMAIL_ENABLED !== "true" ||
    process.env.EMAIL_ENABLED !== "true"
  )
    return;
  const base = new URL(process.env.APP_URL || "http://localhost:3000");
  if (
    base.username ||
    base.password ||
    (process.env.EMAIL_MODE === "mailpit"
      ? process.env.NODE_ENV !== "development" || !["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)
      : base.protocol !== "https:")
  )
    return;
  const user = await User.findOne({
    _id: farm.farmerId,
    isVerified: true,
    "notificationPreferences.email": { $ne: false },
  })
    .select("email")
    .lean();
  if (!user?.email) return;
  // A durable pre-send claim avoids replay after ambiguous SMTP acceptance or process loss.
  const claim = await Twin.updateOne(
    { ...filter, planAlerts: true, planAlertEmail: true, "pendingAlert.emailClaimed": { $ne: true } },
    { $set: { "pendingAlert.emailClaimed": true } },
  );
  if (!claim.modifiedCount) return;
  const detail = alert.detail || {};
  const evidence = detail.evidence || {};
  const href = new URL(link, base).href;
  const html =
    "<p>Farm: " +
    escape(farm.farmName) +
    "</p><p>" +
    escape(detail.title || "A farm-plan check changed.") +
    "</p><p>" +
    escape(detail.suggestion || "Review the latest available evidence in your farm plan.") +
    "</p><p>Evidence: " +
    escape(evidence.source || "AgriVision farm assessment") +
    " · " +
    escape(evidence.timestamp || alert.dueAt?.toISOString()) +
    '</p><p><a href="' +
    escape(href) +
    '">Open farm monitoring</a></p>';
  await deliver(user.email, "AgriVision farm plan updated", html, {
    messageId: "<farm-plan-" + alert.id + "@agrivision.invalid>",
  });
}

module.exports = { deliverFarmPlanEmail };
