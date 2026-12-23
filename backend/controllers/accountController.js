const User = require("../models/User");
const bcrypt = require("bcryptjs");
const { z } = require("zod");

const profileSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    phone: z
      .string()
      .trim()
      .regex(/^[+0-9 ()-]{0,20}$/)
      .optional(),
    district: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1).max(256),
    newPassword: z
      .string()
      .min(12)
      .max(72)
      .refine((value) => Buffer.byteLength(value, "utf8") <= 72),
  })
  .strict();

const preferencesSchema = z
  .object({
    email: z.boolean(),
  })
  .strict();

exports.updateProfile = async (req, res, next) => {
  const parsed = profileSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid profile information",
    });
  }

  try {
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: parsed.data },
      { returnDocument: "after", runValidators: true },
    ).select("name email role phone district isVerified notificationPreferences");

    return res.json({
      success: true,
      data: user,
    });
  } catch (error) {
    return next(error);
  }
};

exports.changePassword = async (req, res, next) => {
  const parsed = passwordSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid password information",
    });
  }

  try {
    const user = await User.findById(req.user._id).select("+password");

    if (!user || !(await bcrypt.compare(parsed.data.currentPassword, user.password))) {
      return res.status(400).json({
        success: false,
        message: "Incorrect current password",
      });
    }

    if (await bcrypt.compare(parsed.data.newPassword, user.password)) {
      return res.status(400).json({
        success: false,
        message: "Choose a different password",
      });
    }

    const password = await bcrypt.hash(parsed.data.newPassword, 12);

    const result = await User.updateOne(
      {
        _id: user._id,
        password: user.password,
      },
      {
        $set: { password },
        $unset: { passwordResetHash: "", passwordResetExpires: "" },
        $inc: { tokenVersion: 1 },
      },
    );

    if (result.modifiedCount !== 1) {
      return res.status(409).json({
        success: false,
        message: "Account changed. Please sign in again.",
      });
    }

    req.io?.in("account:" + req.user.id).disconnectSockets(true);
    require("../services/sessionService").clear(res);
    return res.json({
      success: true,
      message: "Password changed. Please sign in again.",
    });
  } catch (error) {
    return next(error);
  }
};

exports.updatePreferences = async (req, res, next) => {
  const parsed = preferencesSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid notification preferences",
    });
  }

  try {
    await User.updateOne(
      { _id: req.user._id },
      {
        $set: {
          "notificationPreferences.email": parsed.data.email,
        },
      },
    );

    return res.json({
      success: true,
      data: parsed.data,
    });
  } catch (error) {
    return next(error);
  }
};

exports.logoutAll = async (req, res, next) => {
  try {
    await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });

    req.io?.in("account:" + req.user.id).disconnectSockets(true);
    require("../services/sessionService").clear(res);
    return res.json({
      success: true,
      message: "All sessions revoked",
    });
  } catch (error) {
    return next(error);
  }
};
