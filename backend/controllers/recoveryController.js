const User = require("../models/User");
const bcrypt = require("bcryptjs");
const { z } = require("zod");
const { queueRecovery, deliverOne } = require("../services/recoveryOutbox");
const { createToken, hashToken } = require("../services/tokenService");

const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/);

const emailSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
  })
  .strict();

const verificationSchema = z
  .object({
    token: tokenSchema,
  })
  .strict();

const resetSchema = z
  .object({
    token: tokenSchema,
    password: z
      .string()
      .min(12)
      .max(72)
      .refine((value) => Buffer.byteLength(value, "utf8") <= 72),
  })
  .strict();

async function sendVerification(user) {
  const id = await queueRecovery(user, "verification", createToken(24 * 60));
  if (!id) return { sent: false, status: "unavailable" };
  return (
    (await deliverOne("verification", { userId: user.id, jobId: id })) || { sent: false, status: "pending" }
  );
}

exports.sendVerification = sendVerification;

exports.resendVerification = async (req, res, next) => {
  try {
    if (req.user.isVerified) {
      return res.json({
        success: true,
        message: "Email already verified",
      });
    }

    const delivery = await sendVerification(req.user);

    return res.status(delivery.sent ? 200 : delivery.status === "pending" ? 202 : 503).json({
      success: delivery.sent || delivery.status === "pending",
      message: delivery.sent
        ? "Verification email sent"
        : delivery.status === "pending"
          ? "Verification email queued"
          : "Email delivery unavailable",
    });
  } catch (error) {
    return next(error);
  }
};

exports.verifyEmail = async (req, res, next) => {
  const parsed = verificationSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid verification token",
    });
  }

  try {
    const result = await User.updateOne(
      {
        emailVerificationHash: hashToken(parsed.data.token),
        emailVerificationExpires: { $gt: new Date() },
        isVerified: false,
      },
      {
        $set: { isVerified: true },
        $unset: {
          emailVerificationHash: "",
          emailVerificationExpires: "",
        },
      },
    );

    if (result.modifiedCount !== 1) {
      return res.status(400).json({
        success: false,
        message: "Invalid, expired or used verification token",
      });
    }

    return res.json({
      success: true,
      message: "Email verified successfully",
    });
  } catch (error) {
    return next(error);
  }
};

async function issuePasswordReset(email) {
  const user = await User.findOne({
    email,
    isVerified: true,
  });

  if (!user) return;

  const id = await queueRecovery(user, "reset", createToken(15));
  return id ? { userId: user.id, jobId: id } : null;
}

exports.forgotPassword = async (req, res) => {
  const parsed = emailSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Enter a valid email address",
    });
  }

  // The same for every address, so it says nothing about who has an account.
  if (process.env.EMAIL_ENABLED !== "true")
    return res.status(503).json({ success: false, message: "Email delivery unavailable" });

  let queued;
  try {
    queued = await issuePasswordReset(parsed.data.email);
  } catch {
    console.error("Password recovery enqueue failed");
  }
  res.status(202).json({
    success: true,
    message: "If an eligible account exists, a reset email will be sent.",
  });
  // SMTP is deliberately outside the response path. The persisted lease worker also retries it.
  if (queued)
    void deliverOne("reset", queued).catch(() => console.error("Recovery outbox immediate delivery failed"));
};

exports.resetPassword = async (req, res, next) => {
  const parsed = resetSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid password reset information",
    });
  }

  try {
    const password = await bcrypt.hash(parsed.data.password, 12);

    const resetUser = await User.findOneAndUpdate(
      {
        passwordResetHash: hashToken(parsed.data.token),
        passwordResetExpires: { $gt: new Date() },
        isVerified: true,
      },
      {
        $set: { password },
        $inc: { tokenVersion: 1 },
        $unset: {
          passwordResetHash: "",
          passwordResetExpires: "",
        },
      },
    );

    if (!resetUser) {
      return res.status(400).json({
        success: false,
        message: "Invalid, expired or used reset token",
      });
    }

    req.io?.in("account:" + resetUser.id).disconnectSockets(true);
    require("../services/sessionService").clear(res);
    return res.json({
      success: true,
      message: "Password reset successfully. Please sign in.",
    });
  } catch (error) {
    return next(error);
  }
};
