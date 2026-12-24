const { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } = require("node:crypto");
const User = require("../models/User");
const { createLink, hashToken } = require("./tokenService");
const { sendEmail } = require("./emailService");

const config = {
  verification: {
    path: "/verify-email",
    subject: "Verify your AgriVision email",
    hash: "emailVerificationHash",
    expires: "emailVerificationExpires",
  },
  reset: {
    path: "/reset-password",
    subject: "Reset your AgriVision password",
    hash: "passwordResetHash",
    expires: "passwordResetExpires",
  },
};
const MAX_ATTEMPTS = 4;
const LEASE_MS = 60000;
const retention = 2 * 86400000;

function encryptionKey() {
  return hkdfSync(
    "sha256",
    process.env.RECOVERY_OUTBOX_KEY || process.env.JWT_SECRET,
    "agrisphere",
    "recovery-outbox-encryption-v1",
    32,
  );
}
function encrypt(token, context) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(context));
  const bytes = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), bytes].map((part) => part.toString("base64url")).join(".");
}
function decrypt(payload, context) {
  const [iv, tag, bytes] = payload.split(".").map((part) => Buffer.from(part, "base64url"));
  const cipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(bytes), cipher.final()]).toString("utf8");
}

async function queueRecovery(user, kind, issued) {
  if (process.env.EMAIL_ENABLED !== "true") return null;
  const channel = config[kind];
  const id = randomUUID();
  const job = {
    id,
    status: "pending",
    expiresAt: issued.expires,
    nextAttemptAt: new Date(),
    attempts: 0,
    encrypted: encrypt(issued.token, user.id + ":" + kind + ":" + id),
  };
  const active =
    kind === "verification" ? { isVerified: false } : { isVerified: true, tokenVersion: user.tokenVersion };
  const result = await User.updateOne(
    { _id: user.id, ...active },
    {
      $set: {
        [channel.hash]: issued.hash,
        [channel.expires]: issued.expires,
        ["mailOutbox." + kind]: job,
      },
    },
  );
  return result.modifiedCount ? id : null;
}

async function deliverOne(kind, { userId, jobId, sender = sendEmail } = {}) {
  const field = "mailOutbox." + kind;
  const now = new Date();
  const lease = randomUUID();
  const job = await User.findOneAndUpdate(
    {
      ...(userId ? { _id: userId } : {}),
      ...(jobId ? { [field + ".id"]: jobId } : {}),
      [field + ".expiresAt"]: { $gt: now },
      [field + ".attempts"]: { $lt: MAX_ATTEMPTS },
      $or: [
        { [field + ".status"]: "pending", [field + ".nextAttemptAt"]: { $lte: now } },
        { [field + ".status"]: "processing", [field + ".leaseUntil"]: { $lte: now } },
      ],
    },
    {
      $set: {
        [field + ".status"]: "processing",
        [field + ".lease"]: lease,
        [field + ".leaseUntil"]: new Date(+now + LEASE_MS),
      },
      $inc: { [field + ".attempts"]: 1 },
    },
    { returnDocument: "after" },
  ).select("email +mailOutbox +" + config[kind].hash);
  if (!job) return null;
  const message = job.mailOutbox[kind];
  const identity = { _id: job.id, [field + ".id"]: message.id, [field + ".lease"]: lease };
  let sent = false;
  let terminal = message.attempts >= MAX_ATTEMPTS;
  try {
    const token = decrypt(message.encrypted, job.id + ":" + kind + ":" + message.id);
    const active = await User.exists({ ...identity, [config[kind].hash]: hashToken(token) });
    if (active && +message.expiresAt > Date.now()) {
      const link = createLink(config[kind].path, token);
      sent =
        (
          await sender(
            job.email,
            config[kind].subject,
            '<p><a href="' +
              link +
              '">' +
              config[kind].subject +
              "</a></p><p>If you did not request this, ignore this message.</p>",
            { messageId: "<" + message.id + "@agrivision.invalid>" },
          )
        ).sent === true;
    } else terminal = true;
  } catch {
    console.error("Recovery outbox delivery failed");
  }
  const status = sent ? "sent" : terminal ? "failed" : "pending";
  const updates = { [field + ".status"]: status };
  const unset = { [field + ".lease"]: "", [field + ".leaseUntil"]: "" };
  if (status === "pending")
    updates[field + ".nextAttemptAt"] = new Date(Date.now() + 15000 * 2 ** (message.attempts - 1));
  else {
    updates[field + ".finishedAt"] = new Date();
    unset[field + ".encrypted"] = "";
  }
  await User.updateOne(identity, { $set: updates, $unset: unset });
  return { sent, status };
}

async function tick() {
  for (const kind of Object.keys(config)) {
    const prefix = "mailOutbox." + kind;
    const now = new Date();
    const expired = {
      [prefix + ".status"]: { $in: ["pending", "processing"] },
      $or: [
        { [prefix + ".expiresAt"]: { $lte: now } },
        {
          [prefix + ".status"]: "processing",
          [prefix + ".attempts"]: { $gte: MAX_ATTEMPTS },
          [prefix + ".leaseUntil"]: { $lte: now },
        },
      ],
    };
    await User.updateMany(expired, {
      $set: { [prefix + ".status"]: "failed", [prefix + ".finishedAt"]: now },
      $unset: { [prefix + ".encrypted"]: "" },
    });
    await User.updateMany(
      { [prefix + ".finishedAt"]: { $lte: new Date(Date.now() - retention) } },
      { $unset: { [prefix]: "" } },
    );
    await deliverOne(kind);
  }
}
function startRecoveryWorker() {
  if (process.env.EMAIL_ENABLED !== "true") return () => {};
  let active;
  const run = () => {
    if (!active)
      active = tick()
        .catch(() => console.error("Recovery outbox worker failed"))
        .finally(() => {
          active = null;
        });
  };
  void run();
  const timer = setInterval(run, 5000);
  timer.unref();
  return () => {
    clearInterval(timer);
    return active;
  };
}
module.exports = { queueRecovery, deliverOne, startRecoveryWorker };
